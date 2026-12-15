/**
 * Seeds the optical master data (attribute definitions + dropdown values)
 * into Sanity. Safe to run repeatedly:
 *
 *   - a definition that does not exist is created with a fixed `_id`
 *   - a definition that exists keeps everything the shop changed; only
 *     option values that are still missing are appended (case-insensitive)
 *   - nothing is ever deleted
 *
 * Usage (reads .env.local for the Sanity credentials):
 *
 *   npm run seed:master-data            # apply
 *   npm run seed:master-data -- --dry   # show what would change, write nothing
 *
 * The data lives in src/lib/master-data/optical-attributes.ts so the app can
 * import it too. This script is plain JS (no tsx/ts-node needed): it
 * transpiles that one file with the project's TypeScript package at run time.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";
import { createClient } from "@sanity/client";

const DRY_RUN = process.argv.includes("--dry");

async function loadMasterData() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const file = path.resolve(here, "../src/lib/master-data/optical-attributes.ts");
  const source = readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  });
  const dataUrl = "data:text/javascript;base64," + Buffer.from(outputText).toString("base64");
  return import(dataUrl);
}

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET || "production";
const apiVersion = process.env.NEXT_PUBLIC_SANITY_API_VERSION || "2025-02-19";
const token = process.env.SANITY_API_WRITE_TOKEN;

if (!projectId || !token) {
  console.error("Missing NEXT_PUBLIC_SANITY_PROJECT_ID or SANITY_API_WRITE_TOKEN. Run with: npm run seed:master-data (reads .env.local)");
  process.exit(1);
}

const client = createClient({ projectId, dataset, apiVersion, token, useCdn: false });

function makeOption(defId, value, idx) {
  // Same shape the API route produces when a user adds an option by hand.
  return {
    id: `opt_${defId.replace(/^productAttribute\./, "").replace(/\W+/g, "_")}_${idx}`,
    attributeDefinitionId: defId,
    value,
    isActive: true,
  };
}

async function main() {
  const { OPTICAL_MASTER_DATA, BASE_CATEGORIES, masterAttributeDocId } = await loadMasterData();
  const now = new Date().toISOString();

  // ---- 1. Base categories: create if missing, always flag as system records ----
  console.log("Base categories");
  let categories = await client.fetch(`*[_type == "category"]{_id, id, name, isSystem}`);
  let catTx = client.transaction();
  let catCreated = 0;
  let catFlagged = 0;
  for (const base of BASE_CATEGORIES) {
    const found = categories.find((c) => c._id === base._id);
    if (!found) {
      catTx = catTx.createIfNotExists({
        _id: base._id,
        _type: "category",
        id: base.id,
        name: base.name,
        description: base.description,
        parentId: null,
        isActive: true,
        isSystem: true,
        createdAt: now,
        updatedAt: now,
      });
      catCreated++;
      console.log(`  + ${base.name.padEnd(16)} (${base._id})`);
    } else if (found.isSystem !== true || found.id !== base.id) {
      catTx = catTx.patch(base._id, (p) => p.set({ isSystem: true, id: base.id, updatedAt: now }));
      catFlagged++;
      console.log(`  ~ ${base.name.padEnd(16)} mark as system record`);
    } else {
      console.log(`  = ${base.name.padEnd(16)} ok`);
    }
  }
  if (!DRY_RUN && (catCreated || catFlagged)) {
    await catTx.commit();
    categories = await client.fetch(`*[_type == "category"]{_id, id, name, isSystem}`);
  }

  // ---- 2. Attribute definitions + dropdown values ----
  const existing = await client.fetch(
    `*[_type == "productAttribute"]{_id, categoryId, name, label, inputType, isRequired, displayOrder, options, isSystem}`
  );
  const existingById = new Map(existing.map((d) => [d._id, d]));

  let created = 0;
  let optionsAdded = 0;
  let unchanged = 0;
  let flagged = 0;
  let tx = client.transaction();

  for (const cat of OPTICAL_MASTER_DATA) {
    const catDoc = categories.find((c) => c._id === cat.categoryId);
    if (!catDoc && !DRY_RUN) {
      console.warn(`! category ${cat.categoryId} (${cat.categoryName}) not found in Sanity — skipped`);
      continue;
    }
    if (!catDoc) {
      // dry run: the category would have been created in step 1
      console.log(`\n${cat.categoryName} (${cat.categoryId}) — will be created`);
    }
    if (catDoc) {
      if (catDoc.name.trim().toLowerCase() !== cat.categoryName.toLowerCase()) {
        console.warn(`! ${cat.categoryId} is named "${catDoc.name}" in Sanity, seed expects "${cat.categoryName}" — seeding anyway`);
      }
      console.log(`\n${cat.categoryName} (${cat.categoryId})`);
    }

    cat.attributes.forEach((attr, order) => {
      const _id = masterAttributeDocId(cat.categoryId, attr.name);
      const wantedOptions = attr.inputType === "SELECT" ? attr.options ?? [] : [];
      const current = existingById.get(_id);

      if (!current) {
        const options = wantedOptions.map((v, i) => makeOption(_id, v, i));
        tx = tx.createIfNotExists({
          _id,
          _type: "productAttribute",
          categoryId: cat.categoryId,
          name: attr.name,
          label: attr.label,
          inputType: attr.inputType,
          isRequired: Boolean(attr.isRequired),
          displayOrder: order,
          options,
          isSystem: true, // seeded definition: cannot be deleted from the app
          createdAt: now,
          updatedAt: now,
        });
        created++;
        console.log(`  + ${attr.label.padEnd(30)} ${attr.inputType.padEnd(7)} ${options.length ? options.length + " values" : ""}`);
        return;
      }

      const have = new Set((current.options ?? []).map((o) => String(o.value).trim().toLowerCase()));
      const missing = wantedOptions.filter((v) => !have.has(v.trim().toLowerCase()));
      const needsFlag = current.isSystem !== true;
      if (missing.length === 0 && !needsFlag) {
        unchanged++;
        console.log(`  = ${attr.label.padEnd(30)} up to date`);
        return;
      }

      const startIdx = (current.options ?? []).length;
      const newOptions = missing.map((v, i) => makeOption(_id, v, startIdx + i));
      tx = tx.patch(_id, (p) => {
        let patch = p.set({ isSystem: true, updatedAt: now });
        if (newOptions.length) patch = patch.setIfMissing({ options: [] }).append("options", newOptions);
        return patch;
      });
      optionsAdded += missing.length;
      if (needsFlag) flagged++;
      if (missing.length === 0) {
        console.log(`  ~ ${attr.label.padEnd(30)} mark as system record`);
        return;
      }
      console.log(`  ~ ${attr.label.padEnd(30)} +${missing.length} values: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}`);
    });
  }

  console.log(
    `\nSummary: ${catCreated} categories to create, ${catFlagged} to mark as system; ` +
      `${created} definitions to create, ${flagged} to mark as system, ${optionsAdded} option values to add, ${unchanged} already up to date.`
  );

  if (DRY_RUN) {
    console.log("Dry run — nothing written.");
    return;
  }
  if (created === 0 && optionsAdded === 0 && flagged === 0) {
    console.log("Nothing to do.");
    return;
  }

  await tx.commit();
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
