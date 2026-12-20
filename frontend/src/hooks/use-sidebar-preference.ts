"use client";

import { useSyncExternalStore } from "react";

const key = "automl-studio:sidebar-collapsed";
const eventName = "automl-studio-sidebar-preference";
let fallback = false;

function subscribe(listener: () => void) {
  window.addEventListener(eventName, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(eventName, listener);
    window.removeEventListener("storage", listener);
  };
}

function snapshot(): boolean {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return fallback;
  }
}

function serverSnapshot(): boolean {
  return false;
}

export function useSidebarPreference() {
  const collapsed = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  function setCollapsed(value: boolean) {
    fallback = value;
    try {
      localStorage.setItem(key, String(value));
    } catch {
      /* preference remains in memory */
    }
    window.dispatchEvent(new Event(eventName));
  }
  return { collapsed, setCollapsed };
}
