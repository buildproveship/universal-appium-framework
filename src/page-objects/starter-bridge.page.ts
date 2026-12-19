import { createMobileActions } from "./mobile-actions.js";

const actions = createMobileActions("bps-starter-bridge");

export const { hierarchy, tap, matchBiometric } = actions;
