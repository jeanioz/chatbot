import { parse, unparse } from "papaparse";
import { Artifact } from "@/components/chat/create-artifact";
import { LineChartIcon, SparklesIcon } from "@/components/chat/icons";
import { SpreadsheetEditor } from "@/components/chat/sheet-editor";
import {
  copyToClipboardAction,
  nextVersionAction,
  previousVersionAction,
} from "../common-actions";

function toCleanedCsv(content: string) {
  const parsed = parse<string[]>(content, { skipEmptyLines: true });

  const nonEmptyRows = parsed.data.filter((row) =>
    row.some((cell) => cell.trim() !== "")
  );

  return unparse(nonEmptyRows);
}

type Metadata = Record<string, never>;

export const sheetArtifact = new Artifact<"sheet", Metadata>({
  actions: [
    previousVersionAction(),
    nextVersionAction(),
    copyToClipboardAction({
      description: "Copy as .csv",
      successMessage: "Copied csv to clipboard!",
      transform: toCleanedCsv,
    }),
  ],
  content: ({ content, currentVersionIndex, onSaveContent, status }) => (
    <SpreadsheetEditor
      content={content}
      currentVersionIndex={currentVersionIndex}
      isCurrentVersion={true}
      saveContent={onSaveContent}
      status={status}
    />
  ),
  description: "Useful for working with spreadsheets",
  initialize: () => null,
  kind: "sheet",
  onStreamPart: ({ setArtifact, streamPart }) => {
    if (streamPart.type === "data-sheetDelta") {
      setArtifact((draftArtifact) => ({
        ...draftArtifact,
        content: streamPart.data,
        isVisible: true,
        status: "streaming",
      }));
    }
  },
  toolbar: [
    {
      description: "Format and clean data",
      icon: <SparklesIcon />,
      onClick: ({ sendMessage }) => {
        sendMessage({
          parts: [
            { text: "Can you please format and clean the data?", type: "text" },
          ],
          role: "user",
        });
      },
    },
    {
      description: "Analyze and visualize data",
      icon: <LineChartIcon />,
      onClick: ({ sendMessage }) => {
        sendMessage({
          parts: [
            {
              text: "Can you please analyze and visualize the data by creating a new code artifact in python?",
              type: "text",
            },
          ],
          role: "user",
        });
      },
    },
  ],
});
