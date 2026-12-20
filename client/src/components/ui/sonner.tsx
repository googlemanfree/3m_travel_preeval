import { useTheme } from "next-themes";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="top-right"
      closeButton
      duration={4200}
      visibleToasts={4}
      className="toaster carnet-toaster group"
      toastOptions={{
        duration: 4200,
        classNames: {
          toast: "carnet-toast w-[calc(100vw-2rem)] max-w-md sm:w-auto",
          title: "text-sm font-bold leading-5",
          description: "text-xs leading-5",
        },
      }}
      style={
        {
          "--normal-bg": "var(--toast-paper, var(--popover))",
          "--normal-text": "var(--toast-ink, var(--popover-foreground))",
          "--normal-border": "var(--toast-edge, var(--border))",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
