import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as PELibrary from "pe-library";
import * as ResEdit from "resedit";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const packageJson = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8")
);
const releaseVersion = (process.env.APP_VERSION ?? packageJson.version).trim();
const parsedVersion =
  /^v?(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?(?:[-+][0-9A-Za-z.-]+)?$/.exec(
    releaseVersion
  );

if (!parsedVersion) {
  throw new Error(`Érvénytelen alkalmazásverzió: ${releaseVersion}`);
}

const versionComponents = [
  parsedVersion[1],
  parsedVersion[2],
  parsedVersion[3],
  parsedVersion[4] ?? "0",
].map(Number);

const hasUnsupportedComponent = versionComponents.some(
  (component) => !Number.isSafeInteger(component) || component > 65535
);

if (hasUnsupportedComponent) {
  throw new Error(`A verzió számszakilag nem támogatott: ${releaseVersion}`);
}

const fileVersion = versionComponents.join(".");
const executablePath = path.join(
  projectDirectory,
  "dist",
  "pdf-to-pptx.exe"
);
const executable = PELibrary.NtExecutable.from(
  await readFile(executablePath)
);
const resources = PELibrary.NtExecutableResource.from(executable);
const versionInfoEntries = ResEdit.Resource.VersionInfo.fromEntries(
  resources.entries
);

if (versionInfoEntries.length === 0) {
  throw new Error(`Nem található verzióadat az exe-ben: ${executablePath}`);
}

for (const versionInfo of versionInfoEntries) {
  const languages = versionInfo.getAllLanguagesForStringValues();
  const stringLanguages =
    languages.length > 0 ? languages : [{ lang: 1033, codepage: 1200 }];

  for (const language of stringLanguages) {
    versionInfo.setStringValues(language, {
      CompanyName: "Tamás Dániel - EventHandler",
      FileDescription: "PDF to PPTX converter",
      FileVersion: fileVersion,
      ProductName: "PDF to PPTX",
      ProductVersion: releaseVersion,
      OriginalFilename: "pdf-to-pptx.exe",
      InternalName: "pdf-to-pptx",
      Comments: "https://github.com/dtamas020/PDF_PPTX",
    });
  }

  const [major, minor, patch, revision] = versionComponents;
  versionInfo.fixedInfo.fileVersionMS = major * 0x10000 + minor;
  versionInfo.fixedInfo.fileVersionLS = patch * 0x10000 + revision;
  versionInfo.fixedInfo.productVersionMS = major * 0x10000 + minor;
  versionInfo.fixedInfo.productVersionLS = patch * 0x10000 + revision;
  versionInfo.outputToResourceEntries(resources.entries);
}

resources.outputResource(executable);
await writeFile(executablePath, Buffer.from(executable.generate()));

console.log(`EXE metaadatok beállítva: ${releaseVersion}`);
