import { createMobileActions } from "./mobile-actions.js";

const actions = createMobileActions("companion-demo");

export const { hierarchy, tap, matchBiometric } = actions;
