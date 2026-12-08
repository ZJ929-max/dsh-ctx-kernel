import { readFileSync } from "node:fs";
process.noAsar = true;
const b = readFileSync(process.argv[2], { flag: "r" });
const headerSize = b.readUInt32LE(4);
const jsonStart = b.subarray(0, 64).indexOf(Buffer.from('{"files"'));
console.log(JSON.stringify({ headerSize, jsonStart, u32_8: b.readUInt32LE(8), u32_12: b.readUInt32LE(12), head: b.subarray(jsonStart, jsonStart + 16).toString('utf8') }));
const slice = b.subarray(jsonStart, 8 + headerSize);
console.log("sliceLen", slice.length, "last", JSON.stringify(slice.subarray(slice.length - 8).toString('utf8')));
