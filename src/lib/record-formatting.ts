import type {
  NormalizedRecord,
  TextDecoderMode,
  WorkspaceLogLevel,
} from "@/types/helixscope";

const UTF8_DECODER = new TextDecoder("utf-8");
const LATIN1_DECODER = new TextDecoder("latin1");

export function bytesToHex(rawBytes: number[]) {
  return rawBytes.map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
}

export function bytesToAscii(rawBytes: number[]) {
  return rawBytes
    .map((byte) => (byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : "."))
    .join("");
}

export function decodeRecordBytes(
  rawBytes: number[],
  decoder: TextDecoderMode,
) {
  if (decoder === "ascii") {
    return bytesToAscii(rawBytes);
  }

  if (decoder === "latin1") {
    return LATIN1_DECODER.decode(Uint8Array.from(rawBytes));
  }

  return UTF8_DECODER.decode(Uint8Array.from(rawBytes));
}

export function getRecordDisplayText(
  record: NormalizedRecord,
  decoder: TextDecoderMode,
) {
  if (record.rawBytes.length === 0) {
    return record.textPreview ?? "";
  }

  return decodeRecordBytes(record.rawBytes, decoder);
}

export function formatTimestamp(timestamp: number) {
  return new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}

export function formatShortTime(timestamp: number) {
  return new Intl.DateTimeFormat([], {
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}

export function buildHexRows(records: NormalizedRecord[], bytesPerRow: number) {
  let offset = 0;

  return records.flatMap((record) => {
    const rows = [];

    for (let index = 0; index < record.rawBytes.length; index += bytesPerRow) {
      const slice = record.rawBytes.slice(index, index + bytesPerRow);

      rows.push({
        id: `${record.timestamp}-${index}`,
        direction: record.direction,
        offset,
        hex: slice.map((byte) => byte.toString(16).padStart(2, "0")).join(" "),
        ascii: bytesToAscii(slice),
        timestamp: record.timestamp,
      });

      offset += slice.length;
    }

    return rows;
  });
}

export function deriveMetricKeys(records: NormalizedRecord[]) {
  const metricKeys = new Set<string>(["byteLength"]);

  records.forEach((record) => {
    Object.keys(record.metrics).forEach((key) => {
      metricKeys.add(key);
    });
  });

  return Array.from(metricKeys);
}

export function levelToBadgeVariant(level: WorkspaceLogLevel) {
  if (level === "error") {
    return "destructive" as const;
  }

  if (level === "warn") {
    return "outline" as const;
  }

  return "secondary" as const;
}
