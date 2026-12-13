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
  "PDF_PPTX.exe"
);
const executable = PELibrary.NtExecutable.from(
  await readFile(executablePath)
);
const resources = PELibrary.NtExecutableResource.from(executable);
const versionInfoEntries = ResEdit.Resource.VersionInfo.fromEntries(
  resources.entries
);
const stringValues = {
  CompanyName: "Tamás Dániel - EventHandler",
  FileDescription: "PDF to PPTX converter",
  FileVersion: fileVersion,
  ProductName: "PDF to PPTX",
  ProductVersion: releaseVersion,
  OriginalFilename: "PDF_PPTX.exe",
  InternalName: "PDF_PPTX",
  Comments: "https://github.com/dtamas020/PDF_PPTX",
};

if (versionInfoEntries.length === 0) {
  throw new Error(`Nem található verzióadat az exe-ben: ${executablePath}`);
}

for (const versionInfo of versionInfoEntries) {
  const languages = versionInfo.getAllLanguagesForStringValues();
  const stringLanguages =
    languages.length > 0 ? languages : [{ lang: 1033, codepage: 1200 }];

  for (const language of stringLanguages) {
    versionInfo.setStringValues(language, stringValues);
  }

  const [major, minor, patch, revision] = versionComponents;
  versionInfo.fixedInfo.fileVersionMS = major * 0x10000 + minor;
  versionInfo.fixedInfo.fileVersionLS = patch * 0x10000 + revision;
  versionInfo.fixedInfo.productVersionMS = major * 0x10000 + minor;
  versionInfo.fixedInfo.productVersionLS = patch * 0x10000 + revision;
  versionInfo.outputToResourceEntries(resources.entries);
}

resources.outputResource(executable);
const updatedExecutable = Buffer.from(executable.generate());
const updatedResources = PELibrary.NtExecutableResource.from(
  PELibrary.NtExecutable.from(updatedExecutable)
);
const updatedVersionInfoEntries = ResEdit.Resource.VersionInfo.fromEntries(
  updatedResources.entries
);

if (updatedVersionInfoEntries.length === 0) {
  throw new Error(`Az exe-ből eltűnt a verzióadat: ${executablePath}`);
}

for (const versionInfo of updatedVersionInfoEntries) {
  const languages = versionInfo.getAllLanguagesForStringValues();
  const stringLanguages =
    languages.length > 0 ? languages : [{ lang: 1033, codepage: 1200 }];

  for (const language of stringLanguages) {
    const writtenValues = versionInfo.getStringValues(language);

    for (const [key, expectedValue] of Object.entries(stringValues)) {
      if (writtenValues[key] !== expectedValue) {
        throw new Error(
          `Az exe verzióadata hiányos (${key}, nyelv: ${language.lang}): ${executablePath}`
        );
      }
    }
  }

  const [major, minor, patch, revision] = versionComponents;
  const fixedInfo = versionInfo.fixedInfo;
  if (
    fixedInfo.fileVersionMS !== major * 0x10000 + minor ||
    fixedInfo.fileVersionLS !== patch * 0x10000 + revision ||
    fixedInfo.productVersionMS !== major * 0x10000 + minor ||
    fixedInfo.productVersionLS !== patch * 0x10000 + revision
  ) {
    throw new Error(`Az exe rögzített verzióadata hiányos: ${executablePath}`);
  }
}

await writeFile(executablePath, updatedExecutable);

console.log(`EXE metaadatok beállítva: ${releaseVersion}`);
console.log(`EXE metaadatok ellenőrizve: ${Object.keys(stringValues).join(", ")}`);
