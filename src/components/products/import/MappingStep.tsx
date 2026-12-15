import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SettingsService } from "@/services/settings.service";
import { CustomField } from "@/types/custom-field";
import { MappedData } from "@/app/(dashboard)/products/import/page";

interface MappingStepProps {
  headers: string[];
  rawData: any[];
  onComplete: (mapping: Record<string, string>, mappedData: MappedData[]) => void;
  onBack: () => void;
}

const REQUIRED_FIELDS = [
  { id: "sku", label: "SKU", isRequired: true },
  { id: "name", label: "Product Name", isRequired: true },
  { id: "category", label: "Category", isRequired: true },
  { id: "costPrice", label: "Cost Price", isRequired: true },
  { id: "sellingPrice", label: "Selling Price", isRequired: true },
  { id: "minStockAlert", label: "Min Stock Alert", isRequired: true },
];

const getInitialMapping = (fields: typeof REQUIRED_FIELDS, headers: string[]) => {
  const newMapping: Record<string, string> = {};
  const lowerHeaders = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  
  fields.forEach(field => {
    const fieldIdLower = field.id.toLowerCase().replace(/[^a-z0-9]/g, '');
    const fieldLabelLower = field.label.toLowerCase().replace(/[^a-z0-9]/g, '');
    
    const matchIndex = lowerHeaders.findIndex(h => h === fieldIdLower || h === fieldLabelLower);
    if (matchIndex !== -1) {
      newMapping[field.id] = headers[matchIndex];
    }
  });
  return newMapping;
};

export function MappingStep({ headers, rawData, onComplete, onBack }: MappingStepProps) {
  const [prevHeaders, setPrevHeaders] = useState<string[]>(headers);
  const [mapping, setMapping] = useState<Record<string, string>>(() => getInitialMapping(REQUIRED_FIELDS, headers));
  const [customFields, setCustomFields] = useState<CustomField[]>([]);

  if (headers !== prevHeaders) {
    setPrevHeaders(headers);
    setMapping(getInitialMapping(REQUIRED_FIELDS, headers));
  }

  useEffect(() => {
    SettingsService.getSettings()
      .then(res => {
        const fields = res.customFieldDefinitions?.products || [];
        setCustomFields(fields);
        
        // Auto-map custom fields and merge into mapping
        const lowerHeaders = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
        const customMapping: Record<string, string> = {};
        fields.forEach(field => {
          const fieldIdLower = field.id.toLowerCase().replace(/[^a-z0-9]/g, '');
          const fieldLabelLower = (field.name || "").toLowerCase().replace(/[^a-z0-9]/g, '');
          
          const matchIndex = lowerHeaders.findIndex(h => h === fieldIdLower || h === fieldLabelLower);
          if (matchIndex !== -1) {
            customMapping[field.id] = headers[matchIndex];
          }
        });
        
        setMapping(prev => ({ ...prev, ...customMapping }));
      })
      .catch(console.error);
  }, [headers]);

  const allFields = [...REQUIRED_FIELDS, ...customFields.map(f => ({ id: f.id, label: f.name, isRequired: f.isRequired }))];

  const handleNext = () => {
    // Transform data
    const mappedData: MappedData[] = rawData.map(row => {
      const newRow: any = {};
      allFields.forEach(field => {
        const fileColumn = mapping[field.id];
        if (fileColumn && row[fileColumn] !== undefined) {
          newRow[field.id] = row[fileColumn];
        } else {
          newRow[field.id] = null;
        }
      });
      return newRow;
    });

    onComplete(mapping, mappedData);
  };

  const isMappingValid = REQUIRED_FIELDS.every(f => !!mapping[f.id]);

  return (
    <div className="p-4 sm:p-6">
      <h3 className="text-xl font-semibold mb-4">Map Columns</h3>
      <p className="text-muted-foreground mb-8">
        Match the columns from your uploaded file to the corresponding product fields in the system.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-6 mb-8 max-h-[500px] overflow-y-auto pr-4">
        {allFields.map(field => (
          <div key={field.id} className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-4 sm:items-center p-3 rounded-lg border bg-card">
            <div className="sm:col-span-1">
              <Label className="font-medium text-sm flex items-center">
                {field.label}
                {field.isRequired && <span className="text-destructive ml-1">*</span>}
              </Label>
            </div>
            <div className="sm:col-span-2">
              <Select 
                value={mapping[field.id] || "unmapped"} 
                onValueChange={(val) => setMapping(prev => ({ ...prev, [field.id]: val === "unmapped" ? "" : String(val) }))}
              >
                <SelectTrigger className={!mapping[field.id] && field.isRequired ? "border-destructive/50" : ""}>
                  <SelectValue placeholder="Select column..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unmapped" className="text-muted-foreground italic">-- Do not map --</SelectItem>
                  {headers.map(h => (
                    <SelectItem key={h} value={h}>{h}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-between items-center pt-6 border-t">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back
        </Button>
        <div className="flex items-center gap-4">
          {!isMappingValid && (
            <span className="text-sm text-destructive">Please map all required fields.</span>
          )}
          <Button onClick={handleNext} disabled={!isMappingValid}>
            Next Step
            <ArrowRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </div>
    </div>
  );
}
