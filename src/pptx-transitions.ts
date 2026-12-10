import fs from "node:fs";
import JSZip from "jszip";

const transition_duration_ms = 1000;
const transition_xml =
  `<p:transition spd="med" xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" ` +
  `p14:dur="${transition_duration_ms}" advClick="1"><p:fade/></p:transition>`;

export async function addFadeTransitions(
  pptxPath: string,
  slideCount: number
) {
  const presentation = await JSZip.loadAsync(fs.readFileSync(pptxPath));

  for (let slideNumber = 1; slideNumber <= slideCount; slideNumber++) {
    const slidePath = `ppt/slides/slide${slideNumber}.xml`;
    const slideFile = presentation.file(slidePath);

    if (!slideFile) {
      throw new Error(`A PPTX dia nem található: ${slidePath}`);
    }

    const slideXml = await slideFile.async("string");
    const colorMapCloseTag = "</p:clrMapOvr>";
    const colorMapCloseIndex = slideXml.indexOf(colorMapCloseTag);

    if (colorMapCloseIndex === -1) {
      throw new Error(`Nem található a dia színséma-eleme: ${slidePath}`);
    }

    if (slideXml.includes("<p:transition")) {
      throw new Error(`A dia már tartalmaz áttűnést: ${slidePath}`);
    }

    const insertionIndex = colorMapCloseIndex + colorMapCloseTag.length;
    const updatedSlideXml =
      slideXml.slice(0, insertionIndex) +
      transition_xml +
      slideXml.slice(insertionIndex);

    presentation.file(slidePath, updatedSlideXml);
  }

  const updatedPresentation = await presentation.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
  fs.writeFileSync(pptxPath, updatedPresentation);
}
