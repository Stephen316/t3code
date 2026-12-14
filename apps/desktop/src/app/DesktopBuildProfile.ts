declare const __T3CODE_BUILD_PROFILE__: string | null;

export function resolveDesktopBuildProfile(value: string | undefined): string | null {
  const profile = value?.trim();
  if (!profile) return null;
  if (profile === "dev" || profile === "v2" || !/^[a-z][a-z0-9-]{0,39}$/.test(profile)) {
    throw new Error(
      "T3CODE_DESKTOP_PROFILE must be a lowercase name of at most 40 letters, digits, or hyphens, starting with a letter; dev and v2 are reserved.",
    );
  }
  return profile;
}

export const desktopBuildProfile =
  typeof __T3CODE_BUILD_PROFILE__ === "undefined" ? null : __T3CODE_BUILD_PROFILE__;
