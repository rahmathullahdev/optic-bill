// This is a single Next.js app rooted at the repository root (there is no
// backend/ or frontend/ directory). The previous config pointed at
// non-existent tsconfig files, so the pre-commit hook never actually typechecked
// anything.
module.exports = {
  '*.{ts,tsx}': () => 'npx tsc --noEmit',
};