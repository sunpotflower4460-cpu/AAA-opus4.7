import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";

const directory = Directory.LibraryNoCloud;

export function isMissingFile(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "OS-PLUG-FILE-0008";
}

export async function readNativeText(path: string) {
  try {
    const file = await Filesystem.readFile({ path, directory, encoding: Encoding.UTF8 });
    if (typeof file.data !== "string") throw new Error("nativeRead");
    return file.data;
  } catch (error) {
    if (isMissingFile(error)) return null;
    throw error;
  }
}

export async function writeNativeText(path: string, data: string) {
  await Filesystem.writeFile({ path, data, directory, encoding: Encoding.UTF8, recursive: true });
}

export async function removeNativeText(path: string) {
  try {
    await Filesystem.deleteFile({ path, directory });
  } catch (error) {
    if (!isMissingFile(error)) throw error;
  }
  if (await readNativeText(path) !== null) throw new Error("nativeErase");
}
