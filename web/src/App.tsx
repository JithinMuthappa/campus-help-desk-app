import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  GraduationCap,
  ShieldCheck,
  LogOut,
  MessageSquare,
  Plus,
  Sparkles,
  X,
} from "lucide-react";

type Role = "student" | "staff";
type Status = "Open" | "In-Progress" | "Resolved";
type Category = "Facilities" | "IT Support" | "Housing" | "Dining" | "Other";
type Priority = "Low" | "Medium" | "High";
type User = { id: string; name: string; email: string; role: Role };
type Suggestion = {
  category: Category;
  priority: Priority;
  summary: string;
  draftReply: string;
};
type Ticket = {
  id: string;
  studentId: string;
  studentName?: string;
  title: string;
  description: string;
  category: Category | null;
  priority: Priority | null;
  status: Status;
  aiSuggestion: Suggestion | null;
  aiSuggestionRejected: boolean;
  createdAt: string;
  updatedAt: string;
};
type Comment = {
  id: string;
  body: string;
  createdAt: string;
  authorId?: string;
  authorName: string;
  authorRole: Role;
};

const categories: Category[] = ["Facilities", "IT Support", "Housing", "Dining", "Other"];
const priorities: Priority[] = ["Low", "Medium", "High"];
const statuses: Status[] = ["Open", "In-Progress", "Resolved"];
const tokenKey = "campus-help-desk-token";

async function api<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

function dateLabel(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(date));
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(tokenKey) ?? "");
  const [user, setUser] = useState<User | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [filters, setFilters] = useState({ status: "", category: "", priority: "", search: "" });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [editingSuggestion, setEditingSuggestion] = useState(false);
  const [generatingSuggestion, setGeneratingSuggestion] = useState(false);

  const loadTickets = useCallback(async () => {
    if (!token || !user) return;
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (user.role === "staff" && filters.status) query.set("status", filters.status);
      if (user.role === "staff" && filters.category) query.set("category", filters.category);
      if (user.role === "staff" && filters.priority) query.set("priority", filters.priority);
      if (user.role === "staff" && filters.search) query.set("search", filters.search);
      const result = await api<{ tickets: Ticket[] }>(
        `/api/tickets${query.toString() ? `?${query}` : ""}`,
        token,
      );
      setTickets(result.tickets);
      if (selectedId && !result.tickets.some((ticket) => ticket.id === selectedId)) {
        setSelectedId("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load tickets.");
    } finally {
      setLoading(false);
    }
  }, [filters.category, filters.priority, filters.search, filters.status, selectedId, token, user]);

  const loadTicket = useCallback(
    async (ticketId: string) => {
      if (!ticketId || !token) {
        setSelectedTicket(null);
        setComments([]);
        return;
      }
      try {
        const result = await api<{ ticket: Ticket; comments: Comment[] }>(
          `/api/tickets/${ticketId}`,
          token,
        );
        setSelectedTicket(result.ticket);
        setComments(result.comments);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Unable to load ticket.");
      }
    },
    [token],
  );

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    api<{ user: User }>("/api/auth/me", token)
      .then(({ user: currentUser }) => setUser(currentUser))
      .catch(() => {
        localStorage.removeItem(tokenKey);
        setToken("");
        setError("Your session expired. Please sign in again.");
      });
  }, [token]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    void loadTicket(selectedId);
  }, [loadTicket, selectedId]);

  function signOut() {
    localStorage.removeItem(tokenKey);
    setToken("");
    setUser(null);
    setTickets([]);
    setSelectedId("");
    setNotice("");
    setError("");
  }

  async function submitTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    try {
      const result = await api<{ ticket: Ticket; aiSuggestionError?: string }>(
        "/api/tickets",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            title: form.get("title"),
            description: form.get("description"),
          }),
        },
      );
      setShowNewTicket(false);
      setSelectedId(result.ticket.id);
      await loadTickets();
      setNotice(result.aiSuggestionError ?? "Your ticket was submitted successfully.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to submit your ticket.");
    }
  }

  async function updateTicket(patch: { status?: Status; category?: Category; priority?: Priority }) {
    if (!selectedTicket) return;
    setError("");
    try {
      const endpoint = patch.status ? "status" : "assignment";
      const result = await api<{ ticket: Partial<Ticket> }>(
        `/api/tickets/${selectedTicket.id}/${endpoint}`,
        token,
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      setSelectedTicket({ ...selectedTicket, ...result.ticket });
      setTickets((current) =>
        current.map((ticket) =>
          ticket.id === selectedTicket.id ? { ...ticket, ...result.ticket } : ticket,
        ),
      );
      setNotice("Ticket updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update ticket.");
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket) return;
    const form = new FormData(event.currentTarget);
    try {
      await api(`/api/tickets/${selectedTicket.id}/comments`, token, {
        method: "POST",
        body: JSON.stringify({ body: form.get("body") }),
      });
      event.currentTarget.reset();
      await loadTicket(selectedTicket.id);
      setNotice("Comment added.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add comment.");
    }
  }

  async function saveSuggestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTicket?.aiSuggestion) return;
    const form = new FormData(event.currentTarget);
    const suggestion: Suggestion = {
      category: form.get("category") as Category,
      priority: form.get("priority") as Priority,
      summary: String(form.get("summary")),
      draftReply: String(form.get("draftReply")),
    };
    try {
      await api(`/api/tickets/${selectedTicket.id}/ai-suggestion`, token, {
        method: "PATCH",
        body: JSON.stringify(suggestion),
      });
      setEditingSuggestion(false);
      await loadTicket(selectedTicket.id);
      setNotice("Suggestion saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save suggestion.");
    }
  }

  async function rejectSuggestion() {
    if (!selectedTicket) return;
    try {
      await api(`/api/tickets/${selectedTicket.id}/ai-suggestion`, token, {
        method: "PATCH",
        body: JSON.stringify({ rejected: true }),
      });
      setEditingSuggestion(false);
      await loadTicket(selectedTicket.id);
      setNotice("Suggestion rejected.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to reject suggestion.");
    }
  }

  async function generateSuggestion() {
    if (!selectedTicket) return;
    setGeneratingSuggestion(true);
    setError("");
    try {
      await api(
        `/api/tickets/${selectedTicket.id}/ai-suggestion/generate`,
        token,
        { method: "POST" },
      );
      await loadTicket(selectedTicket.id);
      setNotice("AI suggestions are ready for staff review.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to generate AI suggestions.");
    } finally {
      setGeneratingSuggestion(false);
    }
  }

  if (!user || !token) {
    return (
      <AuthScreen
        onSignedIn={(authToken, authUser) => {
          localStorage.setItem(tokenKey, authToken);
          setToken(authToken);
          setUser(authUser);
        }}
        error={error}
        setError={setError}
        clearError={() => setError("")}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Campus Help Desk home">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <span>Campus<span className="brand-light">Help Desk</span></span>
        </a>
        <div className="sidebar-rule" />
        <div className="nav-caption">WORKSPACE</div>
        <div className="nav-item active"><MessageSquare size={17} /> Tickets</div>
        <div className="sidebar-bottom">
          <div className="user-card">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="user-meta">
              <strong>{user.name}</strong>
              <span>{user.role === "staff" ? "Support staff" : "Student"}</span>
            </div>
          </div>
          <div className="sidebar-help"><CircleHelp size={15} /> Need help? Contact campus support.</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <ChevronRight size={14} /> <strong>Tickets</strong></div>
          <div className="topbar-actions">
            <div className="topbar-role"><span className="live-dot" /> {user.role === "staff" ? "Staff workspace" : "Student portal"}</div>
            <button className="logout-button" onClick={signOut}>
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </header>
        <section className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{user.role === "staff" ? "SUPPORT CENTER" : "YOUR CAMPUS SUPPORT"}</div>
              <h1>{user.role === "staff" ? "Ticket inbox" : "My tickets"}</h1>
              <p>{user.role === "staff" ? "Manage requests and keep students in the loop." : "Get help from campus support and track your requests."}</p>
            </div>
            {user.role === "student" && (
              <button className="primary-button" onClick={() => setShowNewTicket(true)}>
                <Plus size={17} /> New ticket
              </button>
            )}
          </div>

          {error && <div className="alert error-alert"><span>{error}</span><button onClick={() => setError("")}><X size={15} /></button></div>}
          {notice && <div className="alert notice-alert"><Check size={16} /><span>{notice}</span><button onClick={() => setNotice("")}><X size={15} /></button></div>}

          <div className={`workspace-grid ${selectedId ? "has-selection" : ""}`}>
            <section className="ticket-list-panel">
              <div className="list-toolbar">
                <div className="list-count"><strong>{tickets.length}</strong> {user.role === "staff" ? "requests" : tickets.length === 1 ? "ticket" : "tickets"}</div>
                {user.role === "staff" && (
                  <div className="filters">
                    <select aria-label="Filter by status" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
                      <option value="">All statuses</option>
                      {statuses.map((status) => <option key={status}>{status}</option>)}
                    </select>
                    <select aria-label="Filter by category" value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
                      <option value="">All categories</option>
                      {categories.map((category) => <option key={category}>{category}</option>)}
                    </select>
                    <select aria-label="Filter by priority" value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}>
                      <option value="">All priorities</option>
                      {priorities.map((priority) => <option key={priority}>{priority}</option>)}
                    </select>
                    <input aria-label="Search tickets" placeholder="Search..." value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
                  </div>
                )}
              </div>
              {loading ? (
                <div className="empty-state">Loading tickets...</div>
              ) : tickets.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon"><MessageSquare size={22} /></div>
                  <strong>{user.role === "staff" ? "No tickets match your filters" : "No tickets yet"}</strong>
                  <p>{user.role === "staff" ? "Try changing the status filter or search." : "When you submit a request, it will show up here."}</p>
                  {user.role === "student" && <button className="secondary-button" onClick={() => setShowNewTicket(true)}><Plus size={16} /> Create a ticket</button>}
                </div>
              ) : (
                <div className="ticket-cards">
                  {tickets.map((ticket) => (
                    <button className={`ticket-card ${selectedId === ticket.id ? "selected" : ""}`} key={ticket.id} onClick={() => setSelectedId(ticket.id)}>
                      <div className="ticket-card-top"><span className={`status-pill status-${ticket.status.toLowerCase().replace("-", "")}`}><span />{ticket.status}</span><span className="ticket-date"><Clock3 size={13} />{dateLabel(ticket.createdAt)}</span></div>
                      <strong className="ticket-title">{ticket.title}</strong>
                      <span className="ticket-description">{ticket.description}</span>
                      <div className="ticket-card-bottom">
                        {user.role === "staff" && <span className="student-name">{ticket.studentName}</span>}
                        <span className="ticket-labels">{ticket.category && <span className="category-chip">{ticket.category}</span>}{ticket.priority && <span className={`priority-chip priority-${ticket.priority.toLowerCase()}`}>{ticket.priority}</span>}</span>
                        <ArrowUpRight size={15} className="card-arrow" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {selectedId && selectedTicket && (
              <section className="detail-panel">
                <div className="detail-topline">
                  <span className="eyebrow">TICKET DETAILS</span>
                  <button className="icon-button close-detail" onClick={() => setSelectedId("")} aria-label="Close details"><X size={17} /></button>
                </div>
                <div className="detail-title-row"><h2>{selectedTicket.title}</h2><span className={`status-pill status-${selectedTicket.status.toLowerCase().replace("-", "")}`}><span />{selectedTicket.status}</span></div>
                <div className="detail-subtitle">Submitted {dateLabel(selectedTicket.createdAt)}{user.role === "staff" && selectedTicket.studentName && <> · by {selectedTicket.studentName}</>}</div>
                <div className="detail-description">{selectedTicket.description}</div>

                {user.role === "staff" && (
                  <div className="staff-controls">
                    <label>Status<select value={selectedTicket.status} onChange={(event) => void updateTicket({ status: event.target.value as Status })}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
                    <label>Category<select value={selectedTicket.category ?? ""} onChange={(event) => event.target.value && void updateTicket({ category: event.target.value as Category })}><option value="" disabled>Assign category</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
                    <label>Priority<select value={selectedTicket.priority ?? ""} onChange={(event) => event.target.value && void updateTicket({ priority: event.target.value as Priority })}><option value="" disabled>Assign priority</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
                  </div>
                )}
                {user.role === "student" && (selectedTicket.category || selectedTicket.priority) && (
                  <div className="ticket-labels detail-labels">{selectedTicket.category && <span className="category-chip">{selectedTicket.category}</span>}{selectedTicket.priority && <span className={`priority-chip priority-${selectedTicket.priority.toLowerCase()}`}>{selectedTicket.priority} priority</span>}</div>
                )}

                {user.role === "staff" && selectedTicket.aiSuggestion && !selectedTicket.aiSuggestionRejected && (
                  <section className="ai-card">
                    <div className="ai-heading"><div className="ai-title"><span className="ai-icon"><Sparkles size={15} /></span><strong>AI suggestions</strong><span className="review-badge">Review before use</span></div>
                      {!editingSuggestion && <div className="suggestion-actions"><button className="text-button" onClick={() => setEditingSuggestion(true)}>Edit</button><button className="text-button reject-button" onClick={() => void rejectSuggestion()}>Reject</button></div>}
                    </div>
                    {editingSuggestion ? (
                      <form className="suggestion-form" onSubmit={(event) => void saveSuggestion(event)}>
                        <label>Category<select name="category" defaultValue={selectedTicket.aiSuggestion.category}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
                        <label>Priority<select name="priority" defaultValue={selectedTicket.aiSuggestion.priority}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
                        <label>Summary<input name="summary" defaultValue={selectedTicket.aiSuggestion.summary} required maxLength={300} /></label>
                        <label>Draft reply<textarea name="draftReply" defaultValue={selectedTicket.aiSuggestion.draftReply} required maxLength={2000} rows={3} /></label>
                        <div className="suggestion-form-actions"><button type="button" className="secondary-button" onClick={() => setEditingSuggestion(false)}>Cancel</button><button className="primary-button small-button" type="submit"><Check size={14} /> Save suggestion</button></div>
                      </form>
                    ) : (
                      <div className="suggestion-body">
                        <div className="suggestion-badges"><span className="category-chip">{selectedTicket.aiSuggestion.category}</span><span className={`priority-chip priority-${selectedTicket.aiSuggestion.priority.toLowerCase()}`}>{selectedTicket.aiSuggestion.priority}</span></div>
                        <p className="suggestion-summary">{selectedTicket.aiSuggestion.summary}</p>
                        <div className="draft-label">DRAFT REPLY · NOT SENT</div>
                        <p className="draft-reply">{selectedTicket.aiSuggestion.draftReply}</p>
                      </div>
                    )}
                  </section>
                )}
                {user.role === "staff" && selectedTicket.aiSuggestionRejected && <div className="rejected-note">AI suggestion rejected</div>}
                {user.role === "staff" && !selectedTicket.aiSuggestion && !selectedTicket.aiSuggestionRejected && (
                  <section className="ai-card ai-empty">
                    <div className="ai-heading">
                      <div className="ai-title"><span className="ai-icon"><Sparkles size={15} /></span><strong>AI suggestions</strong></div>
                    </div>
                    <p>No suggestions are available for this ticket yet. Generate them for staff review; the ticket status will not change and no reply will be sent.</p>
                    <button className="secondary-button generate-button" onClick={() => void generateSuggestion()} disabled={generatingSuggestion}>
                      <Sparkles size={14} /> {generatingSuggestion ? "Generating..." : "Generate suggestions"}
                    </button>
                  </section>
                )}

                <div className="comments-section">
                  <div className="section-title"><strong>Conversation</strong><span>{comments.length}</span></div>
                  {comments.length === 0 ? <p className="no-comments">No comments yet.</p> : <div className="comment-list">{comments.map((comment) => <article className="comment" key={comment.id}><div className="comment-avatar">{comment.authorName.slice(0, 1)}</div><div className="comment-content"><div className="comment-meta"><strong>{comment.authorName}</strong><span>{comment.authorRole === "staff" ? "Staff" : "Student"} · {dateLabel(comment.createdAt)}</span></div><p>{comment.body}</p></div></article>)}</div>}
                  {user.role === "staff" && <form className="comment-form" onSubmit={(event) => void submitComment(event)}><textarea name="body" placeholder="Write a comment to the student..." aria-label="Comment" rows={2} maxLength={3000} required /><button className="primary-button small-button" type="submit"><MessageSquare size={14} /> Add comment</button></form>}
                </div>
              </section>
            )}
          </div>
        </section>
      </main>

      {showNewTicket && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowNewTicket(false); }}><div className="modal"><div className="modal-heading"><div><div className="eyebrow">CAMPUS SUPPORT</div><h2>Submit a ticket</h2><p>Tell us what you need help with.</p></div><button className="icon-button" onClick={() => setShowNewTicket(false)} aria-label="Close"><X size={19} /></button></div><form className="new-ticket-form" onSubmit={(event) => void submitTicket(event)}><label>Subject<input name="title" placeholder="e.g. Wi-Fi not working in my residence" minLength={5} maxLength={160} required autoFocus /></label><label>What can we help with?<textarea name="description" rows={5} placeholder="Include any details that might help us resolve this..." minLength={10} maxLength={5000} required /></label><div className="form-footnote"><Sparkles size={14} /> AI may suggest a category and reply for staff to review.</div><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowNewTicket(false)}>Cancel</button><button type="submit" className="primary-button"><Plus size={16} /> Submit ticket</button></div></form></div></div>}
    </div>
  );
}

function AuthScreen({
  onSignedIn,
  error,
  setError,
  clearError,
}: {
  onSignedIn: (token: string, user: User) => void;
  error: string;
  setError: (message: string) => void;
  clearError: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [portal, setPortal] = useState<Role>("student");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then(async (response) => {
        if (response.ok) return;
        const data = (await response.json()) as { error?: string };
        if (active) setError(data.error ?? "The support service is unavailable.");
      })
      .catch(() => {
        if (active) setError("The support API is unavailable. Check that the app servers are running.");
      });
    return () => {
      active = false;
    };
  }, [setError]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSubmitting(true);
    setFormError("");
    clearError();
    try {
      const body: Record<string, string> = {
        email: String(form.get("email")),
        password: String(form.get("password")),
      };
      if (mode === "register") {
        body.name = String(form.get("name"));
        if (portal === "staff") {
          body.inviteCode = String(form.get("inviteCode"));
        }
      } else {
        body.role = portal;
      }
      const endpoint =
        mode === "register"
          ? portal === "staff"
            ? "/api/auth/staff/register"
            : "/api/auth/register"
          : "/api/auth/login";
      const result = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await result.json()) as { token?: string; user?: User; error?: string };
      if (!result.ok || !data.token || !data.user) throw new Error(data.error ?? "Unable to sign in.");
      onSignedIn(data.token, data.user);
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand"><span className="brand-mark"><GraduationCap size={21} /></span><span>Campus<span className="brand-light">Help Desk</span></span></div>
      <div className="auth-card">
        <div className="portal-selector" role="group" aria-label="Choose sign-in portal">
          <button
            type="button"
            className={portal === "student" ? "portal-option selected" : "portal-option"}
            aria-pressed={portal === "student"}
            onClick={() => {
              setPortal("student");
              setMode("login");
              setFormError("");
              clearError();
            }}
          >
            <GraduationCap size={16} /> Student
          </button>
          <button
            type="button"
            className={portal === "staff" ? "portal-option selected" : "portal-option"}
            aria-pressed={portal === "staff"}
            onClick={() => {
              setPortal("staff");
              setMode("login");
              setFormError("");
              clearError();
            }}
          >
            <ShieldCheck size={16} /> Staff
          </button>
        </div>
        <div className="auth-icon">{portal === "student" ? <GraduationCap size={24} /> : <ShieldCheck size={24} />}</div>
        <div className="eyebrow">{portal === "student" ? "STUDENT PORTAL" : "STAFF PORTAL"}</div>
        <h1>
          {mode === "register"
            ? `Create ${portal} account`
            : portal === "staff"
              ? "Staff sign in"
              : "Student sign in"}
        </h1>
        <p className="auth-subtitle">
          {mode === "register"
            ? portal === "staff"
              ? "Enter your campus staff invitation code to create your account."
              : "Register to submit and track your campus support requests."
            : portal === "staff"
              ? "Sign in to manage campus support requests."
              : "Sign in to create and track your support requests."}
        </p>
        {portal === "staff" && mode === "login" && (
          <p className="staff-access-note">Staff registration requires an invitation code from your campus administrator.</p>
        )}
        {(formError || error) && <div className="alert error-alert">{formError || error}</div>}
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {mode === "register" && <label>Full name<input name="name" placeholder="Your name" minLength={2} maxLength={100} required autoComplete="name" /></label>}
          {mode === "register" && portal === "staff" && <label>Staff invitation code<input name="inviteCode" type="password" placeholder="Enter your invitation code" minLength={32} maxLength={256} required autoComplete="one-time-code" /></label>}
          <label>Email address<input name="email" type="email" placeholder="you@campus.edu" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" placeholder="At least 8 characters" minLength={mode === "register" ? 8 : 1} maxLength={128} required autoComplete={mode === "login" ? "current-password" : "new-password"} /></label>
          <button className="primary-button auth-submit" disabled={submitting}>{submitting ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"} <ChevronRight size={17} /></button>
        </form>
        {portal === "student" ? (
          <div className="auth-switch">
            {mode === "login" ? "New to campus support?" : "Already have an account?"}
            <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setFormError(""); }}>
              {mode === "login" ? "Create a student account" : "Sign in"}
            </button>
          </div>
        ) : (
          <div className="auth-switch">
            {mode === "login" ? "Need a staff account?" : "Already have a staff account?"}
            <button onClick={() => { setMode(mode === "login" ? "register" : "login"); setFormError(""); }}>
              {mode === "login" ? "Create a staff account" : "Sign in"}
            </button>
          </div>
        )}
      </div>
      <div className="auth-footer">Support for a better campus experience</div>
    </div>
  );
}
