import { toast } from "sonner";
import { Artifact } from "@/components/chat/create-artifact";
import { CopyIcon } from "@/components/chat/icons";
import { ImageEditor } from "@/components/chat/image-editor";
import { nextVersionAction, previousVersionAction } from "../common-actions";

export const imageArtifact = new Artifact({
  actions: [
    previousVersionAction(),
    nextVersionAction(),
    {
      description: "Copy image to clipboard",
      icon: <CopyIcon size={18} />,
      onClick: ({ content }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${content}`;

        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0);
          canvas.toBlob((blob) => {
            if (blob) {
              navigator.clipboard.write([
                new ClipboardItem({ "image/png": blob }),
              ]);
            }
          }, "image/png");
        };

        toast.success("Copied image to clipboard!");
      },
    },
  ],
  content: ImageEditor,
  description: "Useful for image generation",
  kind: "image",
  onStreamPart: ({ streamPart, setArtifact }) => {
    if (streamPart.type === "data-imageDelta") {
      setArtifact((draftArtifact) => ({
        ...draftArtifact,
        content: streamPart.data,
        isVisible: true,
        status: "streaming",
      }));
    }
  },
  toolbar: [],
});
