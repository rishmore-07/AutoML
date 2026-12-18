"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/hooks/use-mounted";

const THEME_OPTIONS = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
] as const;

export function ThemeModeSelector() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className="flex flex-wrap gap-2"
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon;
        const active = mounted && theme === option.id;

        return (
          <Button
            key={option.id}
            type="button"
            size="sm"
            variant={active ? "default" : "outline"}
            aria-pressed={active}
            onClick={() => setTheme(option.id)}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {option.label}
          </Button>
        );
      })}
    </div>
  );
}
