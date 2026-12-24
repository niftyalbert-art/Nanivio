import type {
  NanivioUser,
  AuthSession,
  SignInCredentials,
  PersonalSignUpData,
  ExpertSignUpData,
  BusinessSignUpData,
  ExpertApplication,
  BusinessApplication,
  DriverVerificationApplication,
  DriverSignUpData,
  AdminAuditLogEntry,
  UserDossierResponse,
  AccountRole,
  AccountStatus,
  VerificationStatus,
} from '../types/auth';
import type { PhoneVerificationDiagnostics } from '../types/phoneVerification';
import { socialSignupHeaders, clearSocialSignup } from './socialAuthClient';

const TOKEN_KEY = 'nanivio_auth_token';
const REFRESH_TOKEN_KEY = 'nanivio_auth_refresh_token';
const EXPIRES_AT_KEY = 'nanivio_auth_expires_at';
const USER_KEY = 'nanivio_auth_user';
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

export class AuthClient {
  private refreshInFlight: Promise<{ session: AuthSession; user: NanivioUser } | null> | null = null;
  private authEpoch = 0;

  public getToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  public setToken(token: string) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {}
  }

  public clearToken() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  public getRefreshToken(): string | null {
    try {
      return localStorage.getItem(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  }

  public setRefreshToken(token: string | undefined | null) {
    try {
      if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
      else localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {}
  }

  public clearRefreshToken() {
    try {
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {}
  }

  public getExpiresAt(): number | null {
    try {
      const raw = localStorage.getItem(EXPIRES_AT_KEY);
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  }

  public setExpiresAt(expiresAt: number | undefined | null) {
    try {
      if (typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0) {
        localStorage.setItem(EXPIRES_AT_KEY, String(expiresAt));
      } else {
        localStorage.removeItem(EXPIRES_AT_KEY);
      }
    } catch {}
  }

  public clearExpiresAt() {
    try {
      localStorage.removeItem(EXPIRES_AT_KEY);
    } catch {}
  }

  public storeSession(session: AuthSession, user: NanivioUser) {
    this.setToken(session.token);
    if (session.refreshToken) this.setRefreshToken(session.refreshToken);
    if (session.expiresAt) this.setExpiresAt(session.expiresAt);
    this.setStoredUser(user);
  }

  public shouldRefreshSoon(): boolean {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return false;
    const expiresAt = this.getExpiresAt();
    if (!expiresAt) return false;
    return Date.now() + REFRESH_BUFFER_MS >= expiresAt;
  }

  public async refreshSession(): Promise<{ session: AuthSession; user: NanivioUser } | null> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return null;
    if (this.refreshInFlight) return this.refreshInFlight;

    const epoch = this.authEpoch;
    this.refreshInFlight = (async () => {
      try {
        const res = await fetch('/api/auth/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (epoch !== this.authEpoch) return null;
        const data = await res.json().catch(() => null);
        if (epoch !== this.authEpoch) return null;
        if (res.ok && data?.success && data.session?.token && data.user) {
          this.storeSession(data.session, data.user);
          return { session: data.session as AuthSession, user: data.user as NanivioUser };
        }
        if (res.status === 401 || res.status === 403) {
          // Only clear stored refresh token if the server explicitly rejected it.
          this.clearRefreshToken();
        }
        return null;
      } catch {
        // Network error: keep stored session intact so offline/background users stay signed in.
        return null;
      } finally {
        this.refreshInFlight = null;
      }
    })();

    return this.refreshInFlight;
  }

  public async ensureFreshSession(): Promise<NanivioUser | null> {
    if (!this.getToken()) return null;
    if (this.shouldRefreshSoon()) {
      const refreshed = await this.refreshSession();
      if (refreshed) return refreshed.user;
    }
    return this.getStoredUser();
  }

  public getStoredUser(): NanivioUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  public setStoredUser(user: NanivioUser) {
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {}
  }

  public clearStoredUser() {
    try {
      localStorage.removeItem(USER_KEY);
    } catch {}
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['x-nanivio-token'] = token;
    }
    return headers;
  }

  // --- Phone OTP Operations (Didit) ---

  public async sendPhoneOtp(
    phoneNumber: string,
    channel: 'sms' | 'whatsapp' = 'sms'
  ): Promise<{
    success: boolean;
    message: string;
    cooldownSeconds: number;
    channel: string;
    provider: 'didit';
  }> {
    const res = await fetch('/api/auth/phone/otp/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber, channel }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to send verification code.');
    }
    return data;
  }

  public async verifyPhoneOtp(
    phoneNumber: string,
    code: string
  ): Promise<{
    success: boolean;
    message: string;
    verifiedPhone: string;
    verificationToken: string;
  }> {
    const res = await fetch('/api/auth/phone/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber, code }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to verify OTP.');
    }
    return data;
  }

  // --- Authentication Operations ---

  public async sendSignupEmail(identity: { email: string; phoneNumber: string }) {
    const response = await fetch('/api/auth/email/otp/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(identity),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to send verification email.');
    return result as { success: true; cooldownSeconds: number; message: string };
  }

  public async verifySignupEmail(identity: { email: string; phoneNumber: string }, code: string) {
    const response = await fetch('/api/auth/email/otp/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...identity, code }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Unable to verify email.');
    return result as { success: true; verifiedEmail: string; verifiedPhone: string; verificationToken: string; expiresInSeconds: number };
  }

  public async signIn(identifier: string, password: string): Promise<{ session: AuthSession; user: NanivioUser }> {
    const res = await fetch('/api/auth/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to sign in.');
    }
    this.storeSession(data.session, data.user);
    return data;
  }

  public async signInWithAdminToken(masterKey: string): Promise<{ session: AuthSession; user: NanivioUser }> {
    const res = await fetch('/api/admin/auth/master-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterKey }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Invalid administrative authorization key.');
    }
    this.storeSession(data.session, data.user);
    return data;
  }

  public async registerPersonal(data: PersonalSignUpData): Promise<{ session: AuthSession; user: NanivioUser; nvId: string }> {
    const res = await fetch('/api/auth/register/personal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...socialSignupHeaders(data.email) },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Registration failed.');
    }
    this.storeSession(json.session, json.user);
    clearSocialSignup();
    return json;
  }

  public async registerExpert(data: ExpertSignUpData): Promise<{ session: AuthSession; user: NanivioUser; expertApp: ExpertApplication; nvId: string }> {
    const res = await fetch('/api/auth/register/expert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...socialSignupHeaders(data.personal.email) },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Expert application submission failed.');
    }
    this.storeSession(json.session, json.user);
    clearSocialSignup();
    return json;
  }

  public async registerBusiness(data: BusinessSignUpData): Promise<{ session: AuthSession; user: NanivioUser; businessApp: BusinessApplication; nvId: string; businessNvId: string }> {
    const res = await fetch('/api/auth/register/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...socialSignupHeaders(data.personal.email) },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Business registration failed.');
    }
    this.storeSession(json.session, json.user);
    clearSocialSignup();
    return json;
  }

  public async registerDriver(data: DriverSignUpData): Promise<{ session: AuthSession; user: NanivioUser; driverApp: DriverVerificationApplication; nvId: string }> {
    const res = await fetch('/api/auth/register/driver', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...socialSignupHeaders(data.personal.email) },
      body: JSON.stringify(data),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new Error(json.error || 'Driver registration failed.');
    }
    this.storeSession(json.session, json.user);
    clearSocialSignup();
    return json;
  }

  public async signOut(): Promise<void> {
    this.authEpoch += 1;
    const token = this.getToken();
    try {
      if (token) {
        await fetch('/api/auth/signout', {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify({ token }),
        });
      }
    } catch {}
    this.clearToken();
    this.clearRefreshToken();
    this.clearExpiresAt();
    this.clearStoredUser();
  }

  public async getSession(): Promise<NanivioUser | null> {
    const token = this.getToken();
    if (!token) {
      const refreshed = await this.refreshSession();
      return refreshed ? refreshed.user : null;
    }
    if (this.shouldRefreshSoon()) {
      const refreshed = await this.refreshSession();
      if (refreshed) return refreshed.user;
    }
    try {
      const res = await fetch('/api/auth/session', {
        headers: this.getHeaders(),
      });
      if (res.status === 401) {
        const refreshed = await this.refreshSession();
        if (refreshed) return refreshed.user;
        // Keep stored user if offline/transient; clear only when refresh token was absent or rejected.
        if (!this.getRefreshToken()) {
          this.clearToken();
          this.clearExpiresAt();
          this.clearStoredUser();
          return null;
        }
        return this.getStoredUser();
      }
      const data = await res.json();
      if (data.success && data.user) {
        this.setStoredUser(data.user);
        return data.user;
      }
      return this.getStoredUser();
    } catch {
      return this.getStoredUser();
    }
  }

  public async requestPasswordRecovery(identifier: string): Promise<{ resetToken: string; message: string; maskedEmail: string }> {
    const res = await fetch('/api/auth/recovery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Recovery request failed.');
    }
    return data;
  }

  public async resetPassword(token: string, newPassword: string): Promise<boolean> {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only the purpose-bound HttpOnly recovery cookie authorizes this route.
      body: JSON.stringify({ newPassword }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Password reset failed.');
    }
    return true;
  }

  public async updateProfile(updates: Partial<NanivioUser>): Promise<NanivioUser> {
    const res = await fetch('/api/auth/profile/update', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(updates),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Profile update failed.');
    }
    this.setStoredUser(data.user);
    return data.user;
  }

  // --- Admin Endpoints ---

  public async verifyAdmin(): Promise<boolean> {
    try {
      const res = await fetch('/api/admin/auth/verify', {
        headers: this.getHeaders(),
      });
      const data = await res.json();
      return !!(res.ok && data.success && data.isAdmin);
    } catch {
      return false;
    }
  }

  public async getAdminUsers(query?: string, role?: AccountRole, status?: AccountStatus): Promise<NanivioUser[]> {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (role) params.set('role', role);
    if (status) params.set('status', status);

    const res = await fetch(`/api/admin/users?${params.toString()}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to fetch users list.');
    }
    return data.users || [];
  }

  public async searchByNvId(nvId: string): Promise<UserDossierResponse> {
    const res = await fetch(`/api/admin/users/search-nv?nvId=${encodeURIComponent(nvId)}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || `No dossier found for NV ID: ${nvId}`);
    }
    return data.dossier;
  }

  public async updateUserStatus(userId: string, status: AccountStatus, reason?: string): Promise<NanivioUser> {
    const res = await fetch('/api/admin/users/status', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ userId, status, reason }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to update user status.');
    }
    return data.user;
  }

  public async grantUserSubscriptionOrMinutes(
    userId: string,
    tier: string,
    minutes: number,
    isTrial: boolean,
    notes?: string,
    requestId?: string
  ): Promise<{ success: boolean; message: string; user: NanivioUser; subscription: any }> {
    const res = await fetch('/api/admin/users/grant-subscription', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ userId, tier, minutes, isTrial, notes, requestId }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to grant subscription or minutes.');
    }
    return data;
  }

  public async getAdminExperts(status?: VerificationStatus): Promise<ExpertApplication[]> {
    const params = new URLSearchParams();
    if (status) params.set('status', status);

    const res = await fetch(`/api/admin/experts?${params.toString()}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to fetch expert applications.');
    }
    return data.applications || [];
  }

  public async reviewExpert(
    appId: string,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND',
    notes?: string
  ): Promise<ExpertApplication> {
    const res = await fetch('/api/admin/experts/review', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ appId, action, notes }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to review expert application.');
    }
    return data.expertApp;
  }

  public async toggleExpertFeatured(appId: string, featured: boolean): Promise<ExpertApplication> {
    const res = await fetch('/api/admin/experts/featured', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ appId, featured }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to update featured state.');
    }
    return data.expertApp;
  }

  public async getAdminBusinesses(status?: VerificationStatus): Promise<BusinessApplication[]> {
    const params = new URLSearchParams();
    if (status) params.set('status', status);

    const res = await fetch(`/api/admin/businesses?${params.toString()}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to fetch business applications.');
    }
    return data.applications || [];
  }

  public async reviewBusiness(
    appId: string,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND',
    notes?: string
  ): Promise<BusinessApplication> {
    const res = await fetch('/api/admin/businesses/review', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ appId, action, notes }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to review business application.');
    }
    return data.businessApp;
  }

  public async getAdminDrivers(status?: VerificationStatus): Promise<DriverVerificationApplication[]> {
    const params = new URLSearchParams();
    if (status) params.set('status', status);

    const res = await fetch(`/api/admin/drivers?${params.toString()}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to fetch driver applications.');
    }
    return data.applications || [];
  }

  public async reviewDriver(
    appId: string,
    action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO' | 'SUSPEND',
    notes?: string
  ): Promise<DriverVerificationApplication> {
    const res = await fetch('/api/admin/drivers/review', {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify({ appId, action, notes }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to review driver application.');
    }
    return data.driverApp;
  }

  public async getAdminAuditLogs(limit?: number, targetNvId?: string, action?: string): Promise<AdminAuditLogEntry[]> {
    const params = new URLSearchParams();
    if (limit) params.set('limit', String(limit));
    if (targetNvId) params.set('targetNvId', targetNvId);
    if (action) params.set('action', action);

    const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
      headers: this.getHeaders(),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Failed to fetch audit logs.');
    }
    return data.logs || [];
  }

  public async getPhoneVerificationDiagnostics(signal?: AbortSignal): Promise<PhoneVerificationDiagnostics> {
    const res = await fetch('/api/admin/phone-verification/diagnostics', {
      headers: this.getHeaders(),
      cache: 'no-store',
      signal,
    });
    const data = await res.json();
    if (!res.ok || !data.success || !data.diagnostics) {
      throw new Error(data.error || 'Phone verification diagnostics could not be loaded.');
    }
    return data.diagnostics;
  }

  public async getLiveVerifiedExperts(): Promise<ExpertApplication[]> {
    try {
      const res = await fetch('/api/services/experts/live');
      const data = await res.json();
      return data.success ? data.experts || [] : [];
    } catch {
      return [];
    }
  }

  public async getLiveVerifiedBusinesses(): Promise<BusinessApplication[]> {
    try {
      const res = await fetch('/api/services/businesses/live');
      const data = await res.json();
      return data.success ? data.businesses || [] : [];
    } catch {
      return [];
    }
  }

  public async getGeoMatchedServices(params?: {
    country?: string;
    state?: string;
    city?: string;
    language?: string;
    type?: string;
    category?: string;
    q?: string;
    onlyOnline?: boolean;
  }): Promise<{ userLocation: any; count: number; results: any[] }> {
    try {
      const query = new URLSearchParams();
      if (params?.country) query.set('country', params.country);
      if (params?.state) query.set('state', params.state);
      if (params?.city) query.set('city', params.city);
      if (params?.language) query.set('language', params.language);
      if (params?.type) query.set('type', params.type);
      if (params?.category) query.set('category', params.category);
      if (params?.q) query.set('q', params.q);
      if (params?.onlyOnline) query.set('onlyOnline', 'true');

      const res = await fetch(`/api/services/geo-match?${query.toString()}`);
      const data = await res.json();
      return data.success
        ? { userLocation: data.userLocation, count: data.count, results: data.results || [] }
        : { userLocation: null, count: 0, results: [] };
    } catch {
      return { userLocation: null, count: 0, results: [] };
    }
  }
}

export const authClient = new AuthClient();
