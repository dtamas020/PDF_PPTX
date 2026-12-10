import fs from "node:fs";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import PptxGenJS from "pptxgenjs";
import { createInterface } from "node:readline/promises";
import { addFadeTransitions } from "./pptx-transitions.js";

const exec_file = promisify(execFile);

function runGhostscript(executable: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const process = spawn(executable, args, { windowsHide: true });
    const remainingOutput: Record<"stdout" | "stderr", string> = {
      stdout: "",
      stderr: "",
    };
    let diagnosticOutput = "";

    const handleLine = (line: string) => {
      diagnosticOutput = `${diagnosticOutput}\n${line}`.slice(-4000);
      const pageMatch = /^\s*Page\s+(\d+)\s*$/i.exec(line);
      const pageNumber = pageMatch?.[1];

      if (pageNumber) {
        const imageName = `page-${pageNumber.padStart(4, "0")}.png`;
        console.log(`PNG elmentve: ${imageName}`);
      }
    };

    const consumeOutput = (stream: "stdout" | "stderr", chunk: Buffer) => {
      const lines = `${remainingOutput[stream]}${chunk.toString("utf8")}`.split(
        /\r?\n/
      );
      remainingOutput[stream] = lines.pop() ?? "";

      for (const line of lines) {
        handleLine(line);
      }
    };

    process.stdout.on("data", (chunk: Buffer) =>
      consumeOutput("stdout", chunk)
    );
    process.stderr.on("data", (chunk: Buffer) =>
      consumeOutput("stderr", chunk)
    );
    process.once("error", reject);
    process.once("close", (code, signal) => {
      handleLine(remainingOutput.stdout);
      handleLine(remainingOutput.stderr);

      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(
          `A Ghostscript hibával állt le (${code ?? signal ?? "ismeretlen"}). ${diagnosticOutput.trim()}`
        )
      );
    });
  });
}

async function waitForExit() {
  const readline = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  await readline.question("Nyomj egy gombot a kilépéshez...");
  readline.close();
}

const render_dpi = 300;
const max_page_dimension = 13.333;

function getPngDimensions(imagePath: string) {
  const header = Buffer.alloc(24);
  const fileDescriptor = fs.openSync(imagePath, "r");
  let bytesRead: number;

  try {
    bytesRead = fs.readSync(fileDescriptor, header, 0, header.length, 0);
  } finally {
    fs.closeSync(fileDescriptor);
  }

  if (
    bytesRead !== header.length ||
    header.toString("hex", 0, 8) !== "89504e470d0a1a0a"
  ) {
    throw new Error(`Érvénytelen PNG fájl: ${imagePath}`);
  }

  const width = header.readUInt32BE(16);
  const height = header.readUInt32BE(20);

  if (width === 0 || height === 0) {
    throw new Error(`Érvénytelen PNG méret: ${imagePath}`);
  }

  return { width, height };
}

async function selectInputPdf() {
  const script = [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$dialog = New-Object System.Windows.Forms.OpenFileDialog",
    "$dialog.Title = 'PDF fájl kiválasztása'",
    "$dialog.Filter = 'PDF fájlok (*.pdf)|*.pdf'",
    "$dialog.Multiselect = $false",
    "if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {",
    "  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding -ArgumentList $false",
    "  [Console]::Write($dialog.FileName)",
    "}",
  ].join("\n");
  const { stdout } = await exec_file("powershell.exe", [
    "-NoProfile",
    "-STA",
    "-Command",
    script,
  ]);
  const selectedFile = stdout.trim();

  if (!selectedFile) {
    throw new Error("A fájlkiválasztás megszakítva.");
  }

  return selectedFile;
}

async function main() {
  console.log("PDF → PPTX konvertálás indul...");


  const input_pdf =
    process.platform === "win32"
      ? await selectInputPdf()
      : path.resolve("./input.pdf");

  if (!fs.existsSync(input_pdf)) {
    throw new Error(`A PDF nem található: ${input_pdf}`);
  }

  // drop the last part from the input_pdf path to get the directory
  const output_dir = input_pdf.substring(0, input_pdf.lastIndexOf(path.sep));
  
  // create the output image directory with the same file name as the input pdf but with _images suffix
  const image_dir = path.join(output_dir, path.basename(input_pdf, path.extname(input_pdf)) + "_images");
  
  // create the output pptx path with the same file name as the input pdf but with .pptx extension
  const output_pptx = path.join(output_dir, path.basename(input_pdf, path.extname(input_pdf)) + ".pptx");


  fs.mkdirSync(image_dir, { recursive: true });

  // Régi PNG-k törlése
  for (const file of fs.readdirSync(image_dir)) {
    if (file.toLowerCase().endsWith(".png")) {
      fs.unlinkSync(path.join(image_dir, file));
    }
  }

  console.log("PDF → PNG...");

  const ghostscriptRoots = [
    process.env.ProgramFiles && path.join(process.env.ProgramFiles, "gs"),
    process.env["ProgramFiles(x86)"] &&
    path.join(process.env["ProgramFiles(x86)"], "gs"),
  ].filter((root): root is string => Boolean(root));
  const ghostscriptPath = ghostscriptRoots
    .flatMap((root) => {
      try {
        return fs
          .readdirSync(root)
          .sort()
          .reverse()
          .map((version) => path.join(root, version, "bin", "gswin64c.exe"));
      } catch {
        return [];
      }
    })
    .find((candidate) => fs.existsSync(candidate));
  const ghostscriptExecutable =
    process.env.GS_EXECUTABLE || ghostscriptPath || "gswin64c.exe";

  await runGhostscript(ghostscriptExecutable, [
    "-dSAFER",
    "-dBATCH",
    "-dNOPAUSE",
    "-sDEVICE=png16m",
    `-r${render_dpi}`,
    "-dTextAlphaBits=4",
    "-dGraphicsAlphaBits=4",
    "-sOutputFile=" + path.join(image_dir, "page-%04d.png"),
    input_pdf,
  ]);

  const images = fs
    .readdirSync(image_dir)
    .filter((file) => file.toLowerCase().endsWith(".png"))
    .sort();

  if (images.length === 0) {
    throw new Error("Nem jött létre egyetlen PNG oldal sem.");
  }

  console.log(`${images.length} oldal elkészült.`);

  const firstImageName = images[0];
  if (!firstImageName) {
    throw new Error("Nem található a konvertált első oldal.");
  }

  const firstImageSize = getPngDimensions(
    path.join(image_dir, firstImageName)
  );
  const pageScale = Math.min(
    1 / render_dpi,
    max_page_dimension / Math.max(firstImageSize.width, firstImageSize.height)
  );
  const page_width = firstImageSize.width * pageScale;
  const page_height = firstImageSize.height * pageScale;

  const pptx = new PptxGenJS();

  pptx.defineLayout({
    name: "PDF_PAGE",
    width: page_width,
    height: page_height,
  });
  pptx.layout = "PDF_PAGE";
  pptx.author = "PDF to PPTX";
  pptx.subject = "PDF konvertálás";
  pptx.title = path.basename(input_pdf, path.extname(input_pdf));
  pptx.company = "PDF to PPTX";
  pptx.lang = "hu-HU";

  for (let index = 0; index < images.length; index++) {
    const image_name = images[index];
    const image_path = path.resolve(image_dir, image_name);

    console.log(
      `[${index + 1}/${images.length}] Kép feldolgozása: ${image_name}`
    );

    const imageSize = getPngDimensions(image_path);
    const imageScale = Math.min(
      page_width / imageSize.width,
      page_height / imageSize.height
    );
    const image_width = imageSize.width * imageScale;
    const image_height = imageSize.height * imageScale;

    const slide = pptx.addSlide();
    slide.background = {
      color: "FFFFFF",
    };

    slide.addImage({
      path: image_path,
      x: (page_width - image_width) / 2,
      y: (page_height - image_height) / 2,
      w: image_width,
      h: image_height,
    });
  }

  console.log("PPTX generálás...");

  await pptx.writeFile({
    fileName: output_pptx,
  });

  console.log("FADE áttűnés beállítása (1 másodperc)...");
  await addFadeTransitions(output_pptx, images.length);

  console.log("");
  console.log("Kész!");
  console.log(`PPTX: ${path.resolve(output_pptx)}`);

  await waitForExit();
}

main().catch(async (error) => {
  console.error("");
  console.error("HIBA:");
  console.error(error);
  await waitForExit();
  process.exit(1);
});
