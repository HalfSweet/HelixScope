import type { DecoderMode, WorkspaceRecord } from "@/types/workbench";

const textDecoder = new TextDecoder("utf-8");

export function decodeBytes(bytes: number[], mode: DecoderMode): string {
  switch (mode) {
    case "ascii":
      return bytes
        .map((byte) => {
          if ((byte >= 32 && byte <= 126) || byte === 9) {
            return String.fromCharCode(byte);
          }

          return ".";
        })
        .join("");
    case "hex-string":
      return bytes.map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
    case "utf-8":
    default:
      return textDecoder.decode(Uint8Array.from(bytes));
  }
}

export function formatHexDump(bytes: number[]): string[] {
  const lines: string[] = [];

  for (let index = 0; index < bytes.length; index += 16) {
    const slice = bytes.slice(index, index + 16);
    const offset = index.toString(16).padStart(4, "0");
    const hex = slice.map((value) => value.toString(16).padStart(2, "0")).join(" ");
    const ascii = slice
      .map((value) => {
        if (value >= 32 && value <= 126) {
          return String.fromCharCode(value);
        }

        return ".";
      })
      .join("");

    lines.push(`${offset}  ${hex.padEnd(47, " ")}  ${ascii}`);
  }

  return lines;
}

export function summarizeRecord(record: WorkspaceRecord, mode: DecoderMode): string {
  if (mode === "utf-8" && record.textPreview) {
    return record.textPreview;
  }

  return decodeBytes(record.rawBytes, mode);
}

export function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date);

  return `${time}.${date.getMilliseconds().toString().padStart(3, "0")}`;
}
