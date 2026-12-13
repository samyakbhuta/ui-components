// @vitest-environment node
import { expect, test } from "vitest";
import { attachmentKind, attachmentType, readAttachment, storeAttachment } from "./attachments.ts";

test("an attachment's kind comes from its type, or its name when it has none", () => {
  expect(attachmentKind(new File(["x"], "a.png", { type: "image/png" }))).toBe("image");
  expect(attachmentKind({ name: "scan.JPG" })).toBe("image");
  expect(attachmentKind({ name: "logo.svg" })).toBe("text");
  expect(attachmentKind({ name: "r.pdf" })).toBe("pdf");
  expect(attachmentKind({ name: "data", type: "application/json" })).toBe("text");
  expect(attachmentKind({ name: "notes.md" })).toBe("text");
  expect(attachmentKind({ name: "movie.mov" })).toBe("file");
  expect(attachmentType({ name: "movie.mov" })).toBe("application/octet-stream");
  expect(attachmentType({ name: "x.bin", type: "image/heic" })).toBe("image/heic");
});

test("readAttachment reads a File as base64 and a data: address, and text as text", async () => {
  const read = await readAttachment(new File(["héllo"], "notes.txt", { type: "text/plain" }));
  expect(read).toEqual({
    name: "notes.txt",
    type: "text/plain",
    size: 6,
    data: Buffer.from("héllo").toString("base64"),
    url: `data:text/plain;base64,${Buffer.from("héllo").toString("base64")}`,
    text: "héllo",
  });
  const image = await readAttachment(new File([new Uint8Array([137, 80, 78, 71])], "a.png", { type: "image/png" }));
  expect(image).toMatchObject({ type: "image/png", data: "iVBORw==" });
  expect(image!.text).toBeUndefined();
});

test("readAttachment reads a saved attachment from its url, and gives null without one", async () => {
  const read = await readAttachment({ name: "a.png", type: "image/png", url: "data:image/png;base64,iVBORw==" });
  expect(read).toMatchObject({ name: "a.png", type: "image/png", size: 4, data: "iVBORw==" });
  expect(await readAttachment({ name: "gone.png" })).toBeNull();
});

test("storeAttachment turns a File into plain data that survives JSON, up to maxSize", async () => {
  const small = await storeAttachment(new File(["hi"], "a.txt", { type: "text/plain" }));
  expect(JSON.parse(JSON.stringify(small))).toEqual({ name: "a.txt", type: "text/plain", size: 2, url: "data:text/plain;base64,aGk=" });
  const big = await storeAttachment(new File(["hello"], "b.txt", { type: "text/plain" }), { maxSize: 4 });
  expect(big).toEqual({ name: "b.txt", type: "text/plain", size: 5 });
  const plain = { name: "c.txt", url: "https://example.com/c.txt" };
  expect(await storeAttachment(plain)).toBe(plain);
  // What it stores reads back the same.
  expect((await readAttachment(small))!.text).toBe("hi");
});
