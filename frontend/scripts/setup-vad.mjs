import {
  mkdirSync,
  copyFileSync,
  readdirSync,
} from "node:fs";

import { join } from "node:path";

const root = process.cwd();

const target = join(root, "public", "vad");

const vadSource = join(
  root,
  "node_modules",
  "@ricky0123",
  "vad-web",
  "dist"
);

const onnxSource = join(
  root,
  "node_modules",
  "onnxruntime-web",
  "dist"
);

mkdirSync(target, { recursive: true });

for (const file of [
  "silero_vad_v5.onnx",
  "vad.worklet.bundle.min.js",
]) {
  copyFileSync(
    join(vadSource, file),
    join(target, file)
  );
}

for (const file of readdirSync(onnxSource)) {
  if (
    file.endsWith(".wasm") ||
    file.endsWith(".mjs")
  ) {
    copyFileSync(
      join(onnxSource, file),
      join(target, file)
    );
  }
}

console.log("Dial2AI VAD assets prepared successfully!");
