/** The profile screens of the Sanremo YOU of a preparation method (route in `home.routes.ts`). */
export function sanremoProfilesPath(machine: string): string[] {
  return ['/home/profile/preparations', machine, 'sanremo', 'profiles'];
}

export function sanremoProfilePath(machine: string, profile: string): string[] {
  return [...sanremoProfilesPath(machine), profile];
}

export function sanremoLibraryPath(machine: string, group: string): string[] {
  return [...sanremoProfilesPath(machine), 'library', group];
}

/** The scheduler of the Sanremo YOU, below its machine page. */
export function sanremoSchedulePath(machine: string): string[] {
  return ['/home/profile/preparations', machine, 'machine', 'schedule'];
}
