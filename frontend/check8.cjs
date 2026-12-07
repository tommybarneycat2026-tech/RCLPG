const fs = require("fs");
const code = fs.readFileSync("src/pages/SalesLogPage.jsx", "utf8");
const lines = code.split("\n");
// Find all )} after line 1417 that could be the ternary closer
for (let i = 1417; i < lines.length; i++) {
  const trimmed = lines[i].trim();
  if (trimmed === ")}" || trimmed === ")") {
    console.log("Line " + (i+1) + ": " + lines[i]);
    // Show context
    if (i > 0) console.log("  prev: " + lines[i-1].trim());
    if (i < lines.length - 1) console.log("  next: " + lines[i+1].trim());
  }
}
