// Shared conservative POV envelope. The near-plane corner radius remains
// below 0.16 m at the maximum horizontal field of view, allowing sway
// without crossing the player's collision envelope.
export const POV_NEAR_METERS = 0.08;
export const POV_MAX_HORIZONTAL_FOV_DEG = 110;
export const POV_MAX_SWAY_METERS = 0.035;
export const POV_MAX_BOB_METERS = 0.12;
export const POV_NEAR_CLEARANCE_METERS = 0.20;
