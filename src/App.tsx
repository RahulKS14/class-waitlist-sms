import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createMockApi } from './services/mockApi';
import type {
  ClassItem,
  ClassSummary,
  SmsNotification,
  WaitlistApi,
  WaitlistEntryWithStudent,
} from './types/waitlist';
import { sanitizeTextInput } from './utils/sanitize';
import { logAnalyticsInteraction } from './utils/telemetry';
import { type StudentFormErrors, validateStudentForm } from './utils/validation';

export interface AppProps {
  api?: WaitlistApi;
}

export function App({ api }: AppProps) {
  const [simulateFailures, setSimulateFailures] = useState(false);
  const simulateFailuresRef = useRef(simulateFailures);

  useEffect(() => {
    simulateFailuresRef.current = simulateFailures;
  }, [simulateFailures]);

  const activeApi = useMemo<WaitlistApi>(() => {
    if (api) {
      return api;
    }
    return createMockApi({
      shouldSimulateFailure: () => simulateFailuresRef.current,
    });
  }, [api]);

  const [pendingRequests, setPendingRequests] = useState(0);
  const isLoading = pendingRequests > 0;

  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedClassDetail, setSelectedClassDetail] = useState<ClassItem | null>(
    null,
  );
  const [waitlistEntries, setWaitlistEntries] = useState<
    WaitlistEntryWithStudent[]
  >([]);
  const [notifications, setNotifications] = useState<SmsNotification[]>([]);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [formErrors, setFormErrors] = useState<StudentFormErrors>({});

  const trackAsync = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      setPendingRequests((count) => count + 1);
      try {
        return await operation();
      } finally {
        setPendingRequests((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  const loadDashboard = useCallback(async () => {
    setLoadError(null);
    try {
      const [classList, notificationLog] = await trackAsync(() =>
        Promise.all([activeApi.listClasses(), activeApi.listNotifications()]),
      );
      setClasses(classList);
      setNotifications(notificationLog);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Network error while loading classes. Please retry.',
      );
    }
  }, [activeApi, trackAsync]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const loadWaitlist = useCallback(
    async (classId: string) => {
      setWaitlistError(null);
      try {
        const response = await trackAsync(() =>
          activeApi.getClassWaitlist(classId),
        );
        setSelectedClassDetail(response.class);
        setWaitlistEntries(response.entries);
      } catch (error) {
        setWaitlistError(
          error instanceof Error
            ? error.message
            : 'Network error while loading waitlist. Please retry.',
        );
      }
    },
    [activeApi, trackAsync],
  );

  const handleSelectClass = (classId: string) => {
    setSelectedClassId(classId);
    setActionError(null);
    setFormErrors({});
    void loadWaitlist(classId);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(sanitizeTextInput(value));
  };

  const filteredClasses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return classes;
    }
    return classes.filter(
      (cls) =>
        cls.name.toLowerCase().includes(query) ||
        cls.instructor.toLowerCase().includes(query),
    );
  }, [classes, searchQuery]);

  const handleAddStudent = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActionError(null);

    if (!selectedClassId) {
      return;
    }

    const validation = validateStudentForm(studentName, studentPhone);
    if (!validation.isValid) {
      setFormErrors(validation.errors);
      return;
    }

    setFormErrors({});
    try {
      await trackAsync(() =>
        activeApi.addStudentToWaitlist(selectedClassId, {
          name: validation.sanitizedName,
          phone_e164: validation.sanitizedPhone,
        }),
      );
      logAnalyticsInteraction();
      setStudentName('');
      setStudentPhone('');

      const [updatedWaitlist, updatedClasses] = await trackAsync(() =>
        Promise.all([
          activeApi.getClassWaitlist(selectedClassId),
          activeApi.listClasses(),
        ]),
      );
      setSelectedClassDetail(updatedWaitlist.class);
      setWaitlistEntries(updatedWaitlist.entries);
      setClasses(updatedClasses);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to add student to waitlist. Please retry.',
      );
    }
  };

  const handleRemoveEntry = async (entryId: string) => {
    if (!selectedClassId) {
      return;
    }
    setActionError(null);
    try {
      await trackAsync(() => activeApi.removeFromWaitlist(entryId));
      logAnalyticsInteraction();

      const [updatedWaitlist, updatedClasses] = await trackAsync(() =>
        Promise.all([
          activeApi.getClassWaitlist(selectedClassId),
          activeApi.listClasses(),
        ]),
      );
      setSelectedClassDetail(updatedWaitlist.class);
      setWaitlistEntries(updatedWaitlist.entries);
      setClasses(updatedClasses);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to remove student from waitlist. Please retry.',
      );
    }
  };

  const handleNotifyNext = async () => {
    if (!selectedClassId) {
      return;
    }
    setActionError(null);
    try {
      const result = await trackAsync(() =>
        simulateFailures
          ? activeApi.notifyNextInLine(selectedClassId, {
              simulate_failure: true,
            })
          : activeApi.notifyNextInLine(selectedClassId),
      );
      logAnalyticsInteraction();

      setNotifications((prev) => {
        const withoutDuplicate = prev.filter(
          (item) => item.id !== result.notification.id,
        );
        return [result.notification, ...withoutDuplicate];
      });

      const [updatedWaitlist, updatedClasses] = await trackAsync(() =>
        Promise.all([
          activeApi.getClassWaitlist(selectedClassId),
          activeApi.listClasses(),
        ]),
      );
      setSelectedClassDetail(updatedWaitlist.class);
      setWaitlistEntries(updatedWaitlist.entries);
      setClasses(updatedClasses);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to notify next student. Please retry.',
      );
    }
  };

  const handleRetrySms = async (notificationId: string) => {
    setActionError(null);
    try {
      const updated = await trackAsync(() =>
        simulateFailures
          ? activeApi.retrySmsNotification(notificationId, {
              simulate_failure: true,
            })
          : activeApi.retrySmsNotification(notificationId),
      );
      logAnalyticsInteraction();

      setNotifications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : 'Failed to retry SMS delivery. Please try again.',
      );
    }
  };

  const hasWaitingStudent = waitlistEntries.some(
    (entry) => entry.status === 'waiting',
  );

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1 className="app-title">
            Class Waitlist SMS Notification Job (Twilio Mock)
          </h1>
          <p className="app-subtitle">
            Floor staff queue console with simulated 3G latency and Twilio mock
            dispatch.
          </p>
        </div>

        <label className="sim-toggle" htmlFor="simulate-failure-toggle">
          <input
            id="simulate-failure-toggle"
            type="checkbox"
            checked={simulateFailures}
            onChange={(e) => {
              setSimulateFailures(e.target.checked);
            }}
          />
          <span>Simulate Spotty Network / SMS Failure</span>
        </label>
      </header>

      <main>
        {isLoading && (
          <div className="status-banner" role="status" aria-live="polite">
            Loading data (simulated 3G connection)...
          </div>
        )}

        {loadError && (
          <div className="error-banner" role="alert" aria-live="assertive">
            <p>{loadError}</p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                void loadDashboard();
              }}
            >
              Retry
            </button>
          </div>
        )}

        {actionError && (
          <div className="error-banner" role="alert" aria-live="assertive">
            <p>{actionError}</p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setActionError(null);
              }}
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="dashboard-grid">
          <section className="panel" aria-labelledby="classes-heading">
            <div className="panel-header">
              <h2 id="classes-heading" className="panel-title">
                Classes
              </h2>
            </div>

            <div className="field-group">
              <label htmlFor="class-search" className="field-label">
                Search Classes
              </label>
              <input
                id="class-search"
                type="text"
                className="input"
                value={searchQuery}
                onChange={(e) => {
                  handleSearchChange(e.target.value);
                }}
                placeholder="Filter by class or instructor"
              />
            </div>

            {filteredClasses.length === 0 ? (
              <p className="empty-state">No data found</p>
            ) : (
              <ul className="class-list">
                {filteredClasses.map((cls) => (
                  <li key={cls.id}>
                    <button
                      type="button"
                      className="class-card-btn"
                      aria-pressed={selectedClassId === cls.id}
                      onClick={() => {
                        handleSelectClass(cls.id);
                      }}
                    >
                      <span className="class-card-title">{cls.name}</span>
                      <span className="class-card-meta">
                        Instructor: {cls.instructor} | Enrolled:{' '}
                        {cls.enrolled_count}/{cls.capacity} | Waiting:{' '}
                        {cls.waiting_count}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel" aria-labelledby="waitlist-heading">
            <div className="panel-header">
              <h2 id="waitlist-heading" className="panel-title">
                Class Waitlist
              </h2>
              {selectedClassId && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={isLoading || !hasWaitingStudent}
                  onClick={() => {
                    void handleNotifyNext();
                  }}
                >
                  Notify Next in Line
                </button>
              )}
            </div>

            {waitlistError && (
              <div className="error-banner" role="alert" aria-live="assertive">
                <p>{waitlistError}</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    if (selectedClassId) {
                      void loadWaitlist(selectedClassId);
                    }
                  }}
                >
                  Retry
                </button>
              </div>
            )}

            {!selectedClassId ? (
              <p className="empty-state">
                Select a class to view and manage its waitlist.
              </p>
            ) : (
              <>
                {selectedClassDetail && (
                  <div className="class-summary-bar">
                    <div>
                      <strong>{selectedClassDetail.name}</strong> —{' '}
                      {selectedClassDetail.instructor}
                    </div>
                    <div className="mono">
                      Seats: {selectedClassDetail.enrolled_count}/
                      {selectedClassDetail.capacity}
                    </div>
                  </div>
                )}

                {waitlistEntries.length === 0 ? (
                  <p className="empty-state">No data found</p>
                ) : (
                  <div className="table-wrapper">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th scope="col">Pos</th>
                          <th scope="col">Student</th>
                          <th scope="col">Phone</th>
                          <th scope="col">Status</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {waitlistEntries.map((entry) => (
                          <tr key={entry.id}>
                            <td>{entry.position}</td>
                            <td>{entry.student.name}</td>
                            <td className="mono">{entry.student.phone_e164}</td>
                            <td>
                              <span
                                className={
                                  entry.status === 'notified'
                                    ? 'badge badge-solid'
                                    : 'badge'
                                }
                              >
                                {entry.status}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-secondary"
                                aria-label={`Remove ${entry.student.name} from waitlist`}
                                disabled={isLoading}
                                onClick={() => {
                                  void handleRemoveEntry(entry.id);
                                }}
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <form
                  className="waitlist-form"
                  noValidate
                  onSubmit={(e) => {
                    void handleAddStudent(e);
                  }}
                >
                  <h3 className="form-title">Add Student to Waitlist</h3>

                  <div className="field-group">
                    <label htmlFor="student-name" className="field-label">
                      Student Name
                    </label>
                    <input
                      id="student-name"
                      type="text"
                      className={
                        formErrors.name ? 'input input-error' : 'input'
                      }
                      value={studentName}
                      aria-invalid={formErrors.name ? 'true' : 'false'}
                      aria-describedby={
                        formErrors.name ? 'student-name-error' : undefined
                      }
                      onChange={(e) => {
                        setStudentName(e.target.value);
                        if (formErrors.name) {
                          setFormErrors((prev) => ({
                            ...prev,
                            name: undefined,
                          }));
                        }
                      }}
                      placeholder="e.g., Priya Sharma"
                    />
                    {formErrors.name && (
                      <p
                        id="student-name-error"
                        className="field-error"
                        role="alert"
                      >
                        {formErrors.name}
                      </p>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="student-phone" className="field-label">
                      Phone Number (E.164)
                    </label>
                    <input
                      id="student-phone"
                      type="text"
                      className={
                        formErrors.phone_e164 ? 'input input-error' : 'input'
                      }
                      value={studentPhone}
                      aria-invalid={formErrors.phone_e164 ? 'true' : 'false'}
                      aria-describedby={
                        formErrors.phone_e164
                          ? 'student-phone-error'
                          : undefined
                      }
                      onChange={(e) => {
                        setStudentPhone(e.target.value);
                        if (formErrors.phone_e164) {
                          setFormErrors((prev) => ({
                            ...prev,
                            phone_e164: undefined,
                          }));
                        }
                      }}
                      placeholder="+14155550100"
                    />
                    {formErrors.phone_e164 && (
                      <p
                        id="student-phone-error"
                        className="field-error"
                        role="alert"
                      >
                        {formErrors.phone_e164}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={isLoading}
                  >
                    Add to Waitlist
                  </button>
                </form>
              </>
            )}
          </section>
        </div>

        <section className="panel" aria-labelledby="notifications-heading">
          <div className="panel-header">
            <h2 id="notifications-heading" className="panel-title">
              SMS Notification Log
            </h2>
          </div>

          {notifications.length === 0 ? (
            <p className="empty-state">No SMS notifications sent yet.</p>
          ) : (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">To</th>
                    <th scope="col">Message</th>
                    <th scope="col">Status</th>
                    <th scope="col">Attempts</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.map((sms) => (
                    <tr key={sms.id}>
                      <td className="mono">{sms.to_phone}</td>
                      <td>
                        <div>{sms.message}</div>
                        {sms.error && (
                          <div className="field-error">{sms.error}</div>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            sms.status === 'failed'
                              ? 'badge badge-error'
                              : sms.status === 'sent'
                                ? 'badge badge-solid'
                                : 'badge'
                          }
                        >
                          {sms.status}
                        </span>
                      </td>
                      <td>{sms.attempts}</td>
                      <td>
                        {sms.status === 'failed' ? (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={isLoading}
                            onClick={() => {
                              void handleRetrySms(sms.id);
                            }}
                          >
                            Retry SMS
                          </button>
                        ) : (
                          <span className="mono">
                            {sms.sent_at
                              ? new Date(sms.sent_at).toLocaleTimeString()
                              : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
