import { profileHeader } from "./profile-header.js";
import { backendConnection, uploadPdf } from "./backend.js";
import { fileType, pdfPages } from "./import.js";

// LinkedIn exports use CSV quoting for commas, embedded newlines and double quotes.
function records(text = "") {
  const rows = [];
  let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === ",") { row.push(value.trim()); value = ""; }
    else if (!quoted && (c === "\r" || c === "\n")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value.trim()); rows.push(row); row = []; value = "";
    } else value += c;
  }
  if (quoted) throw new Error("The export contains an incomplete CSV record.");
  row.push(value.trim()); rows.push(row);
  const keys = rows.shift().map(col => col.toLowerCase());
  return rows.filter(fields => fields.some(Boolean)).map(fields =>
    Object.fromEntries(keys.map((key, index) => [key, fields[index] || ""])));
}

export function fromExport(profileCsv, positionsCsv) {
  const profile = records(profileCsv)[0];
  if (!profile || !("first name" in profile || "last name" in profile)) {
    throw new Error("Choose the Profile.csv from your LinkedIn export.");
  }
  const current = records(positionsCsv).filter(p => p.title &&
    ("finished on" in p || "end date" in p) && !p["finished on"] && !p["end date"]);
  current.sort((a,b) => (Date.parse(b["started on"]) || 0) - (Date.parse(a["started on"]) || 0));
  return {
    fullName: [profile["first name"], profile["last name"]].filter(Boolean).join(" "),
    title: profile.headline || current[0]?.title || "",
    location: profile["geo location"] || profile["location"] || profile["geo location name"] || "",
  };
}

export async function readLinkedInFiles(files, ai = false) {
  if (files.some(file => /\.pdf$/i.test(file.name))) {
    if (files.length !== 1) throw new Error("Choose one LinkedIn profile PDF at a time.");
    fileType(files[0]);
    const config = await backendConnection();
    if (config) return uploadPdf(config, files[0], ai);
    if (ai) throw new Error("Connect your Einer server in Settings to use OpenAI.");
    const [items] = await pdfPages(files[0], 1);
    return profileHeader(items);
  }
  const parts = {};
  const allowed = new Set(["profile.csv", "positions.csv"]);
  const limit = 5 * 1024 * 1024;
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    if (files[0].size > 32 * 1024 * 1024) throw new Error("For large exports, select the extracted CSV files.");
    const { unzipSync, strFromU8 } = await import("./vendor/fflate.js");
    const leaf = name => name.split("/").pop().toLowerCase();
    const extracted = unzipSync(new Uint8Array(await files[0].arrayBuffer()), {
      filter(entry) {
        if (entry.name.startsWith("__MACOSX/") || !allowed.has(leaf(entry.name))) return false;
        if (entry.originalSize > limit) throw new Error("Export CSV exceeds 5 MB.");
        return true;
      }
    });
    for (const [path, data] of Object.entries(extracted)) parts[leaf(path)] = strFromU8(data);
  } else {
    for (const file of files) {
      const name = file.name.toLowerCase();
      if (!allowed.has(name) || file.size > limit) throw new Error("Choose Profile.csv and optionally Positions.csv, up to 5 MB each.");
      parts[name] = await file.text();
    }
  }
  return fromExport(parts["profile.csv"], parts["positions.csv"]);
}
