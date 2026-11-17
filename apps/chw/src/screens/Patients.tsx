/**
 * Patient list, registration and the patient record.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CONSENT_STATES, SEXES, describeMeasurements, type ConsentStatus, type RiskLevel, type Sex } from '@rhm/shared';
import { ReferralLetter, focusName } from '../components/screening-parts.tsx';
import {
  Alert,
  ChoiceGroup,
  Empty,
  Field,
  PatientMark,
  RiskBadge,
  Screen,
  SectionHead,
  StatStrip,
  SyncBadge,
  formatDate,
  initials,
  relativeDay,
  SkeletonList,
} from '../components/shell.tsx';
import {
  IconActivity,
  IconAlert,
  IconCheck,
  IconChevronRight,
  IconClock,
  IconPatients,
  IconPlus,
  IconSearch,
  RiskIcon,
} from '../components/icons.tsx';
import { useUnlocked } from '../state/session.tsx';
import { META_KEYS, getMeta, setMeta } from '../db/local.ts';
import { fetchLocations, type PlaceRow } from '../sync/api.ts';
import {
  createPatient,
  getPatient,
  getPatientHistory,
  lastResults,
  searchPatients,
  type PatientView,
  type VisitBundleView,
} from '../db/repository.ts';

export function PatientListScreen() {
  const { key } = useUnlocked();
  const [term, setTerm] = useState('');
  const [patients, setPatients] = useState<PatientView[]>([]);
  const [results, setResults] = useState<Map<string, RiskLevel>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void lastResults().then(setResults);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const results = await searchPatients(key, term);
      if (!cancelled) {
        setPatients(results);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, term]);

  return (
    <Screen title="Patients">
      <Field label="Search">
        <input
          className="input"
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Name, patient code or village"
          autoCapitalize="words"
        />
      </Field>

      <Link to="/patients/new" className="btn btn--primary mb-16">
        <IconPlus size={19} /> Register a new patient
      </Link>

      {loading ? (
        <SkeletonList rows={5} />
      ) : patients.length === 0 ? (
        <Empty
          icon={term ? IconSearch : IconPatients}
          title={term ? 'No patient matches that' : 'No patients yet'}
          body={
            term
              ? 'Check the spelling, or register the patient as new.'
              : 'Register your first patient to begin screening.'
          }
          action={
            term ? undefined : (
              <Link to="/patients/new" className="btn btn--primary">
                Register a patient
              </Link>
            )
          }
        />
      ) : (
        <ul className="list">
          {patients.map((patient) => (
            <li key={patient.id}>
              <Link to={`/patients/${patient.id}`} className="list__item">
                <PatientMark risk={results.get(patient.id)} />
                <span className="list__body">
                  <span className="list__title">
                    {patient.firstName} {patient.lastName}
                  </span>
                  <span className="list__meta">
                    {patient.age} yrs · {patient.sex.toLowerCase()} · {patient.village} · {patient.localId}
                  </span>
                  {/* The badge sits on its own line: inline, it squeezed the name and
                      the details into each other on a 360px screen. */}
                  {patient.syncStatus !== 'SYNCED' && (
                    <span className="list__tags">
                      <SyncBadge status={patient.syncStatus} />
                    </span>
                  )}
                </span>
                <span className="list__chevron"><IconChevronRight size={19} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------

const SEX_OPTIONS = SEXES.map((value) => ({
  value,
  label: value.charAt(0) + value.slice(1).toLowerCase(),
}));

export function NewPatientScreen() {
  const { key, user, token } = useUnlocked();
  const navigate = useNavigate();
  // Registering from "New screening" carries on into the screening with its focus.
  const thenFocus = useSearchParams()[0].get('focus');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState<Sex | null>(null);
  const [village, setVillage] = useState(user.village ?? '');
  const [parish, setParish] = useState('');
  const [subCounty, setSubCounty] = useState('');
  const [district, setDistrict] = useState('');
  const [places, setPlaces] = useState<PlaceRow[]>([]);

  // Where the patient lives, down to the district. Most patients live where the VHT
  // works, so the form starts from the last patient's place, or the VHT's own village;
  // known villages fill in the rest, from a list kept on the phone for offline use.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cached = (await getMeta<PlaceRow[]>(META_KEYS.locations)) ?? [];
      const last = await getMeta<{ village: string; parish: string; subCounty: string; district: string }>(META_KEYS.lastPlace);
      if (cancelled) return;
      setPlaces(cached);
      // Fills only what is still empty, so nothing the VHT has typed is overwritten.
      const fill = (list: PlaceRow[]) => {
        const start = last ?? list.find((row) => row.village.toLowerCase() === (user.village ?? '').toLowerCase());
        if (!start) return;
        setVillage((v) => v || start.village);
        setParish((v) => v || start.parish);
        setSubCounty((v) => v || start.subCounty);
        setDistrict((v) => v || start.district);
      };
      fill(cached);
      if (token && navigator.onLine) {
        try {
          const fresh = await fetchLocations(token);
          await setMeta(META_KEYS.locations, fresh);
          if (!cancelled) {
            setPlaces(fresh);
            fill(fresh);
          }
        } catch {
          // Offline or refused: the copy on the phone is used.
        }
      }
    })();
    return () => { cancelled = true; };
  }, [token, user.village]);

  function chooseVillage(next: string) {
    setVillage(next);
    const known = places.find((row) => row.village.toLowerCase() === next.trim().toLowerCase());
    if (known) {
      setParish(known.parish);
      setSubCounty(known.subCounty);
      setDistrict(known.district);
    }
  }
  const optionsFor = (pick: (row: PlaceRow) => string) => [...new Set(places.map(pick))].sort();
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const ageNumber = Number.parseInt(age, 10);
    if (!Number.isFinite(ageNumber) || ageNumber < 0 || ageNumber > 130) {
      setError('Enter an age between 0 and 130.');
      return;
    }
    if (!sex) {
      setError('Select the patient’s sex.');
      return;
    }
    if (!consent) {
      setError('Record whether the patient gave consent.');
      return;
    }

    setBusy(true);
    try {
      const patient = await createPatient(key, user.id, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim() || null,
        age: ageNumber,
        sex,
        village: village.trim(),
        parish: parish.trim(),
        subCounty: subCounty.trim(),
        district: district.trim(),
        consentStatus: consent,
      });
      await setMeta(META_KEYS.lastPlace, {
        village: village.trim(), parish: parish.trim(), subCounty: subCounty.trim(), district: district.trim(),
      });
      navigate(thenFocus ? `/screen/${patient.id}?focus=${encodeURIComponent(thenFocus)}` : `/patients/${patient.id}`, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the patient.');
      setBusy(false);
    }
  }

  return (
    <Screen title="New patient" back>
      <form onSubmit={submit}>
        <Field label="First name">
          <input
            className="input"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            autoCapitalize="words"
            required
          />
        </Field>

        <Field label="Last name">
          <input
            className="input"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            autoCapitalize="words"
            required
          />
        </Field>

        <Field label="Age in years">
          <input
            className="input input--number"
            inputMode="numeric"
            pattern="[0-9]*"
            value={age}
            onChange={(event) => setAge(event.target.value.replace(/\D/g, '').slice(0, 3))}
            required
          />
        </Field>

        <Field label="Sex">
          <ChoiceGroup options={SEX_OPTIONS} value={sex} onChange={(next) => setSex(next)} grow />
        </Field>

        <Field label="Village">
          <input
            className="input"
            value={village}
            list="place-villages"
            onChange={(event) => chooseVillage(event.target.value)}
            autoCapitalize="words"
            required
          />
        </Field>
        <Field label="Parish">
          <input className="input" value={parish} list="place-parishes" autoCapitalize="words" required
            onChange={(event) => setParish(event.target.value)} />
        </Field>
        <Field label="Sub-county">
          <input className="input" value={subCounty} list="place-subcounties" autoCapitalize="words" required
            onChange={(event) => setSubCounty(event.target.value)} />
        </Field>
        <Field label="District">
          <input className="input" value={district} list="place-districts" autoCapitalize="words" required
            onChange={(event) => setDistrict(event.target.value)} />
        </Field>
        <datalist id="place-villages">{optionsFor((r) => r.village).map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="place-parishes">{optionsFor((r) => r.parish).map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="place-subcounties">{optionsFor((r) => r.subCounty).map((v) => <option key={v} value={v} />)}</datalist>
        <datalist id="place-districts">{optionsFor((r) => r.district).map((v) => <option key={v} value={v} />)}</datalist>

        <Field label="Phone number" hint="Optional. Used only to send a referral reminder.">
          <input
            className="input"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>

        {/*
          Informed consent (spec s18). Phrased as something the CHW reads out, so the
          record reflects a conversation rather than a tick-box.
        */}
        <div className="card" style={{ background: 'var(--ink-50)' }}>
          <div className="card__label">Consent</div>
          <p className="small" style={{ marginBottom: 12 }}>
            Read to the patient: “I would like to record your health information so the
            health facility can care for you. It is kept private and only shared with
            health workers who are treating you. You can say no, and you can ask us to
            remove it later.”
          </p>
          <ChoiceGroup
            options={[
              { value: 'GRANTED' as ConsentStatus, label: 'Patient agreed' },
              { value: 'DECLINED' as ConsentStatus, label: 'Patient declined' },
            ]}
            value={consent}
            onChange={(next) => setConsent(next)}
            grow
          />
          {consent === 'DECLINED' && (
            <Alert kind="warning">
              The patient declined. Record only what is needed to help them today, and do
              not share their details further.
            </Alert>
          )}
        </div>

        {error && <Alert kind="error">{error}</Alert>}

        <button className="btn btn--primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save patient'}
        </button>

        <p className="muted small center mt-16">
          Saved on this phone straight away. No internet needed.
        </p>
      </form>
    </Screen>
  );
}

// ---------------------------------------------------------------------------

export function PatientDetailScreen() {
  const { key, user } = useUnlocked();
  const { id } = useParams<{ id: string }>();
  // Arriving straight from "Save screening": confirm it, once.
  const location = useLocation();
  const [justSaved] = useState(() => Boolean((location.state as { saved?: boolean } | null)?.saved));
  const navigateTo = useNavigate();
  useEffect(() => {
    // Forget it straight away, so going back to the record or reloading does not repeat it.
    if (justSaved) navigateTo(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [patient, setPatient] = useState<PatientView | null>(null);
  const [history, setHistory] = useState<VisitBundleView[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    const [found, visits] = await Promise.all([getPatient(key, id), getPatientHistory(key, id)]);
    setPatient(found);
    setHistory(visits);
    setLoading(false);
  }, [id, key]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <Screen title="Patient" back>
        <SkeletonList rows={3} header />
      </Screen>
    );
  }

  if (!patient) {
    return (
      <Screen title="Patient" back>
        <Empty icon={IconSearch} title="Patient not found" />
      </Screen>
    );
  }

  // Most recent visit, phrased the way a CHW would say it rather than as a date.
  const lastSeen = history.length === 0 ? '—' : relativeDay(history[0].visit.visitDate);

  return (
    <Screen title={`${patient.firstName} ${patient.lastName}`} back="/patients">
      {justSaved && (
        <div className="saved-note" role="status">
          <span className="saved-note__tick" aria-hidden="true"><IconCheck size={16} /></span>
          Screening saved
        </div>
      )}
      <div className="profile">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <span
            className="list__avatar"
            style={{ width: 58, height: 58, fontSize: 21, borderRadius: 18 }}
            aria-hidden="true"
          >
            {initials(patient.firstName, patient.lastName)}
          </span>
          <div className="list__body">
            <h2 style={{ letterSpacing: '-0.02em' }}>
              {patient.firstName} {patient.lastName}
            </h2>
            <div className="muted small" style={{ marginTop: 3 }}>
              {patient.age} years · {patient.sex.toLowerCase()} · {patient.village}
              {patient.district && <> · {patient.parish} parish, {patient.district}</>}
            </div>
            <div className="list__tags">
              <span className="badge badge--SYNCED" style={{ textTransform: 'none' }}>
                {patient.localId}
              </span>
              <SyncBadge status={patient.syncStatus} />
              {patient.consentStatus !== 'GRANTED' && (
                <span className="badge badge--PENDING">
                  Consent {patient.consentStatus.toLowerCase()}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Three figures that sum up the record, set as plain type rather than in a box. */}
      <StatStrip
        items={[
          { icon: IconActivity, value: history.length, label: 'Visits', tone: 'sky' },
          {
            icon: IconAlert,
            value: history.filter((h) => h.triage?.riskLevel === 'RED').length,
            label: 'Urgent',
            tone: 'rose',
          },
          { icon: IconClock, value: lastSeen, label: 'Last seen', tone: 'teal' },
        ]}
      />

      <Link to={`/screen/${patient.id}`} className="btn btn--primary mb-16">
        Start a new screening
      </Link>

      <SectionHead title="Previous visits" />

      {history.length === 0 ? (
        <Empty icon={IconActivity} title="No visits yet" body="Start a screening to record the first visit." />
      ) : (
        <ul className="list">
          {history.map((entry) => (
            <li key={entry.visit.id} className="card visit">
              {/* What a VHT scans for: when, what for, the result, and where the patient was
                  sent. The readings and the letter open on request. */}
              <div className="visit__head">
                <div>
                  <strong>{formatDate(entry.visit.visitDate)}</strong>
                  <div className="muted small">
                    {entry.visit.focus ? focusName(entry.visit.focus) : 'Screening'}
                  </div>
                </div>
                {entry.triage && <RiskBadge level={entry.triage.riskLevel} />}
              </div>

              {entry.referral && (
                <div className="small visit__referral">Referred to {entry.referral.destination}</div>
              )}
              {entry.visit.syncStatus !== 'SYNCED' && (
                <div className="visit__sync"><SyncBadge status={entry.visit.syncStatus} /></div>
              )}

              {(entry.triage || entry.symptoms.length > 0 || (entry.vitals && describeMeasurements(entry.vitals).length > 0)) && (
                <details className="visit__more">
                  <summary className="small linkish">What was found</summary>
                  {entry.vitals && describeMeasurements(entry.vitals).length > 0 && (
                    <div className="muted small">{describeMeasurements(entry.vitals).join(' · ')}</div>
                  )}
                  {entry.symptoms.length > 0 && (
                    <div className="muted small">Symptoms: {entry.symptoms.map((s) => s.symptomName).join(', ')}</div>
                  )}
                  {entry.triage && <p className="small" style={{ marginBottom: 0 }}>{entry.triage.recommendation}</p>}
                </details>
              )}

              {entry.referral && (
                <details className="visit__more">
                  <summary className="small linkish">Referral letter</summary>
                  <div className="mt-16">
                      <ReferralLetter bare
                        input={{
                          referralCode: entry.referral.id.slice(0, 8).toUpperCase(),
                          writtenAt: entry.referral.createdAt,
                          facility: entry.referral.destination,
                          urgency: entry.referral.urgency,
                          patient: {
                            name: `${patient.firstName} ${patient.lastName}`,
                            age: patient.age,
                            sex: patient.sex,
                            village: patient.village,
                            patientCode: patient.localId,
                          },
                          vht: { name: user.name, identifier: user.chwIdentifier },
                          measurements: entry.vitals ?? {},
                          symptoms: entry.symptoms.filter((s) => s.symptomCode !== 'pregnant').map((s) => s.symptomName),
                          reasons: entry.triage?.triggeredLabels ?? [entry.referral.reason],
                          riskLevel: entry.triage?.riskLevel ?? 'not recorded',
                          rulesetVersion: entry.triage?.rulesetVersion ?? 'unknown',
                          notes: entry.referral.notes,
                        }}
                      />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="muted small center mt-16">
        {CONSENT_STATES.includes(patient.consentStatus) && 'Stored encrypted on this phone.'}
      </p>
    </Screen>
  );
}
