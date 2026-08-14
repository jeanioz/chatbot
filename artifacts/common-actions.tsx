import { toast } from "sonner";
import type { ArtifactAction } from "@/components/chat/create-artifact";
import {
  ClockRewind,
  CopyIcon,
  RedoIcon,
  UndoIcon,
} from "@/components/chat/icons";

/**
 * Toggles between the editor and the diff of the previous version.
 */
export function viewChangesAction<M>(): ArtifactAction<M> {
  return {
    description: "View changes",
    icon: <ClockRewind size={18} />,
    isDisabled: ({ currentVersionIndex }) => currentVersionIndex === 0,
    onClick: ({ handleVersionChange }) => {
      handleVersionChange("toggle");
    },
  };
}

export function previousVersionAction<M>(): ArtifactAction<M> {
  return {
    description: "View Previous version",
    icon: <UndoIcon size={18} />,
    isDisabled: ({ currentVersionIndex }) => currentVersionIndex === 0,
    onClick: ({ handleVersionChange }) => {
      handleVersionChange("prev");
    },
  };
}

export function nextVersionAction<M>(): ArtifactAction<M> {
  return {
    description: "View Next version",
    icon: <RedoIcon size={18} />,
    isDisabled: ({ isCurrentVersion }) => isCurrentVersion,
    onClick: ({ handleVersionChange }) => {
      handleVersionChange("next");
    },
  };
}

/**
 * Copies the artifact content, optionally transformed, to the clipboard.
 */
export function copyToClipboardAction<M>({
  description = "Copy to clipboard",
  successMessage = "Copied to clipboard!",
  transform,
}: {
  description?: string;
  successMessage?: string;
  transform?: (content: string) => string;
} = {}): ArtifactAction<M> {
  return {
    description,
    icon: <CopyIcon size={18} />,
    onClick: ({ content }) => {
      navigator.clipboard.writeText(transform ? transform(content) : content);
      toast.success(successMessage);
    },
  };
}
