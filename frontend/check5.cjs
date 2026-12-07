const fs = require("fs");
const code = fs.readFileSync("src/pages/SalesLogPage.jsx", "utf8");
const lines = code.split("\n");
// Check all occurrences of ") : (" in the file
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes(") : (")) {
    console.log("Line " + (i+1) + ": " + lines[i].trim());
  }
}
// Also check for ") :" patterns
console.log("\nAll ) : patterns:");
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes(") :")) {
    console.log("Line " + (i+1) + ": " + lines[i].trim());
  }
}
