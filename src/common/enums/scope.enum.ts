export enum GrantScope {
  GUARDS = 'guards',
  PATROL = 'patrol',
  INCIDENTS = 'incidents',
  SOS_LOCATION = 'sos_location',
}

export type EstateGrantScope =
  | 'GUARDS'
  | 'PATROL'
  | 'INCIDENTS'
  | 'SOS_LOCATION';

export function toEstateScope(scope: GrantScope | string): EstateGrantScope {
  const normalized = String(scope).trim().toUpperCase();
  switch (normalized) {
    case 'GUARDS':
      return 'GUARDS';
    case 'PATROL':
      return 'PATROL';
    case 'INCIDENTS':
      return 'INCIDENTS';
    case 'SOS_LOCATION':
      return 'SOS_LOCATION';
    default:
      throw new Error(`Unsupported grant scope: ${scope}`);
  }
}

export function fromEstateScope(
  scope: EstateGrantScope | GrantScope | string,
): GrantScope {
  const normalized = String(scope).trim().toLowerCase();
  switch (normalized) {
    case 'guards':
      return GrantScope.GUARDS;
    case 'patrol':
      return GrantScope.PATROL;
    case 'incidents':
      return GrantScope.INCIDENTS;
    case 'sos_location':
      return GrantScope.SOS_LOCATION;
    default:
      throw new Error(`Unsupported grant scope: ${scope}`);
  }
}
