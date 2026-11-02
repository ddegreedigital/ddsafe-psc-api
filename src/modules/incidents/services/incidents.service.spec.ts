import { IncidentsService } from './incidents.service';
import { WorkforceService } from '../../workforce/services/workforce.service';
import { IncidentStatus } from '../../../common/enums/status.enum';
import { IGrantsPort } from '../../grants/interfaces/grants-port.interface';

describe('IncidentsService - Emergency SOS, Dispatch & Resolution Lifecycle', () => {
  let incidentsService: IncidentsService;
  let workforceService: WorkforceService;
  let mockGrantsPort: jest.Mocked<IGrantsPort>;
  const pscId = 'psc-secureforce-001';

  beforeEach(() => {
    workforceService = new WorkforceService();
    mockGrantsPort = {} as any;
    incidentsService = new IncidentsService(workforceService, mockGrantsPort);
  });

  it('should trigger an emergency SOS event with CRITICAL severity and action log', async () => {
    const sos = await incidentsService.triggerSos(pscId, {
      estateId: 'estate-oderasafe',
      guardId: 'guard-001',
      locationDescription: 'North Gate Perimeter Beat',
      distressNotes: 'Physical intrusion distress alarm',
    });

    expect(sos.isSos).toBe(true);
    expect(sos.severity).toBe('CRITICAL');
    expect(sos.status).toBe(IncidentStatus.REPORTED);
    expect(sos.actionHistory).toHaveLength(1);
    expect(sos.actionHistory[0].action).toBe('SOS_TRIGGERED');
  });

  it('should dispatch an eligible backup guard and update incident status', async () => {
    const sos = await incidentsService.triggerSos(pscId, {
      estateId: 'estate-oderasafe',
      guardId: 'guard-001',
      locationDescription: 'North Gate Perimeter Beat',
    });

    const dispatched = await incidentsService.dispatchBackup(pscId, sos.id, {
      backupGuardId: 'guard-001', // Eligible seed guard
      dispatchNotes: 'Motorized patrol unit en route',
    });

    expect(dispatched.status).toBe(IncidentStatus.DISPATCHED);
    expect(dispatched.dispatchedBackupGuardId).toBe('guard-001');
    expect(dispatched.actionHistory.some((a) => a.action === 'BACKUP_DISPATCHED')).toBe(true);
  });

  it('should resolve incident and preserve complete action history', async () => {
    const sos = await incidentsService.triggerSos(pscId, {
      estateId: 'estate-oderasafe',
      guardId: 'guard-001',
      locationDescription: 'North Gate Perimeter Beat',
    });

    const resolved = await incidentsService.resolveIncident(pscId, sos.id, {
      resolutionNotes: 'Trespasser escorted off property, perimeter secured',
    });

    expect(resolved.status).toBe(IncidentStatus.RESOLVED);
    expect(resolved.resolvedAt).toBeDefined();
    expect(resolved.resolutionNotes).toContain('perimeter secured');
    expect(resolved.actionHistory.length).toBeGreaterThanOrEqual(2);
  });
});
