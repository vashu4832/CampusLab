import fs from "node:fs";
import process from "node:process";
const templates = {
  C: [
    "main.c",
    '#include <stdio.h>\nint main(void) { puts("CampusLab"); return 0; }',
    "gcc main.c -o /tmp/main && /tmp/main",
  ],
  CPP: [
    "main.cpp",
    '#include <iostream>\nint main() { std::cout << "CampusLab\\n"; }',
    "g++ main.cpp -o /tmp/main && /tmp/main",
  ],
  JAVA: [
    "Main.java",
    'class Main { public static void main(String[] args) { System.out.println("CampusLab"); } }',
    "java Main.java",
  ],
  PYTHON: ["main.py", 'print("CampusLab")', "python3 main.py"],
  SQL: ["query.sql", "SELECT 'CampusLab';", "sqlite3 :memory: < query.sql"],
  PHP: ["index.php", '<?php echo "CampusLab\\n";', "php index.php"],
  WEB: [
    "index.html",
    '<!doctype html><title>CampusLab</title><link rel="stylesheet" href="style.css"><main>CampusLab</main><script src="app.js"></script>',
    "node app.js",
  ],
};
export function initialize(runtime, root) {
  const template = templates[runtime];
  if (!template) throw Error("Unknown workspace runtime");
  const assets =
    runtime === "WEB"
      ? [
          ["style.css", "main { font: 1.25rem system-ui; }"],
          [
            "app.js",
            'const greeting = "CampusLab"; if (typeof document === "undefined") console.log(greeting); else document.querySelector("main").textContent = greeting;',
          ],
        ]
      : [];
  for (const [name, content] of [
    ...assets,
    [template[0], template[1]],
    [
      "README.md",
      "# " +
        runtime +
        " practical\n\nOpen a terminal in this folder and run\n\n```sh\n" +
        template[2] +
        "\n```",
    ],
  ]) {
    try {
      fs.writeFileSync(root + "/" + name, content + "\n", { flag: "wx" });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
}
if (process.argv[2] === "--check") {
  const { execFileSync } = await import("node:child_process");
  for (const [runtime, [, , command]] of Object.entries(templates)) {
    const root = fs.mkdtempSync("/tmp/template-");
    initialize(runtime, root);
    const output = execFileSync("sh", ["-ec", command], {
      cwd: root,
      encoding: "utf8",
    });
    if (!output.includes("CampusLab")) throw Error(runtime + " starter failed");
  }
}
