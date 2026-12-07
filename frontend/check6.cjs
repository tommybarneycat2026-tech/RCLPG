const fs = require("fs");
const file = "src/pages/SalesLogPage.jsx";
const raw = fs.readFileSync(file);
console.log("File starts with BOM: " + (raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF));
console.log("Has CRLF: " + raw.includes("\r\n"));
console.log("Has lone CR: " + (raw.includes("\r") && !raw.includes("\r\n")));

// Convert CRLF to LF and write back
const converted = raw.toString().replace(/\r\n/g, "\n");
fs.writeFileSync(file, converted);
console.log("\nConverted CRLF to LF. New line count: " + converted.split("\n").length);

// Check line 1671 after conversion
const lines = converted.split("\n");
console.log("Line 1671: " + JSON.stringify(lines[1670]));
