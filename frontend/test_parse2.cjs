const parser = require("@babel/parser");
const fs = require("fs");
const code = fs.readFileSync("test_ternary2.jsx", "utf8");
try {
  parser.parse(code, { sourceType: "module", plugins: ["jsx"] });
  console.log("TERNARY2 TEST: PARSE OK");
} catch (e) {
  console.log("TERNARY2 TEST: FAILED at line " + e.loc.line + ":" + e.loc.column);
  console.log("Message: " + e.message);
}
