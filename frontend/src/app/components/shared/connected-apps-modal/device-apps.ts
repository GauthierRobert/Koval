import type { User } from '../../../models/user.model';

/** Settings saved by the switch of an app that receives planned workouts. */
export type SendingApp = 'garmin' | 'suunto' | 'wahoo' | 'nolio';
/** Apps whose past activities can be imported on demand. */
export type ImportingApp = 'polar' | 'coros' | 'wahoo' | 'suunto';

export interface AppSwitch {
  app: SendingApp;
  labelKey: string;
  hintKey: string;
  isOn: (user: User) => boolean;
}

export interface AppImport {
  app: ImportingApp;
  buttonKey: string;
  importingKey: string;
}

export interface DeviceApp {
  provider: 'garmin' | ImportingApp;
  descriptionKey: string;
  /** Sends planned workouts by itself. */
  switch?: AppSwitch;
  import?: AppImport;
}

/** Watches and bike computers, with what each can do once it is connected. */
export const DEVICE_APPS: readonly DeviceApp[] = [
  {
    provider: 'garmin',
    descriptionKey: 'SETTINGS.APP_DESC_GARMIN',
    switch: {
      app: 'garmin',
      labelKey: 'SETTINGS.GARMIN_AUTO_PUSH_WORKOUTS',
      hintKey: 'SETTINGS.GARMIN_AUTO_PUSH_HINT',
      isOn: (user) => !!user.garminAutoPushWorkouts,
    },
  },
  {
    // Import only: Polar AccessLink cannot create planned workouts.
    provider: 'polar',
    descriptionKey: 'SETTINGS.APP_DESC_POLAR',
    import: {
      app: 'polar',
      buttonKey: 'SETTINGS.POLAR_IMPORT_HISTORY',
      importingKey: 'SETTINGS.POLAR_IMPORTING',
    },
  },
  {
    // Import only until COROS publishes its workout push format to partners.
    provider: 'coros',
    descriptionKey: 'SETTINGS.APP_DESC_COROS',
    import: {
      app: 'coros',
      buttonKey: 'SETTINGS.COROS_IMPORT_HISTORY',
      importingKey: 'SETTINGS.COROS_IMPORTING',
    },
  },
  {
    provider: 'wahoo',
    descriptionKey: 'SETTINGS.APP_DESC_WAHOO',
    switch: {
      app: 'wahoo',
      labelKey: 'SETTINGS.WAHOO_AUTO_PUSH_WORKOUTS',
      hintKey: 'SETTINGS.WAHOO_AUTO_PUSH_HINT',
      isOn: (user) => !!user.wahooAutoPushWorkouts,
    },
    import: {
      app: 'wahoo',
      buttonKey: 'SETTINGS.WAHOO_IMPORT_HISTORY',
      importingKey: 'SETTINGS.WAHOO_IMPORTING',
    },
  },
  {
    provider: 'suunto',
    descriptionKey: 'SETTINGS.APP_DESC_SUUNTO',
    switch: {
      app: 'suunto',
      labelKey: 'SETTINGS.SUUNTO_AUTO_PUSH_WORKOUTS',
      hintKey: 'SETTINGS.SUUNTO_AUTO_PUSH_HINT',
      isOn: (user) => !!user.suuntoAutoPushWorkouts,
    },
    import: {
      app: 'suunto',
      buttonKey: 'SETTINGS.SUUNTO_IMPORT_HISTORY',
      importingKey: 'SETTINGS.SUUNTO_IMPORTING',
    },
  },
];
