export type RoleCode =
  | "SUPER_ADMIN"
  | "PLATFORM_ADMIN"
  | "SHIPPER"
  | "VEHICLE_OWNER"
  | "DRIVER"
  | `STAFF_${string}`
  | string;

export interface UserRole {
  roleId: number;
  roleName: string;
  roleCode: RoleCode;
  systemDefault?: number;
}

export interface CompanySummary {
  companyId?: number;
  companyName?: string;
  panNumber?: string;
  registrationNumber?: string;
  address?: string;
}

export interface StaffSummary {
  staffId?: number;
  shipperId?: number;
  shipperTripAccess?: boolean;
  designation?: string;
}

export interface DigitalContractPendingItem {
  digitalContractId: number;
  bidRequestId: number;
  title?: string;
  acknowledged?: boolean;
}

export interface UserEntity {
  userId: number;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  email: string;
  contactNumber: string;
  username?: string;
  isApproved: boolean;
  isVerified?: boolean;
  emailVerified?: boolean;
  isAdditionalInfoSkipped?: boolean;
  isFirstLogin?: boolean;
  isTermsAgreed?: boolean;
  cancelledOrders?: number;
  blockedUntil?: string | null;
  address?: string | null;
  profileImage?: string | null;
  roles: UserRole[];
  permissions: string[];
  company?: CompanySummary | null;
  staff?: StaffSummary | null;
  digitalContract?: DigitalContractPendingItem[];
  points?: number;
}

export interface UserAddress {
  provinceId?: number;
  provinceName?: string;
  districtId?: number;
  districtName?: string;
  municipalityId?: number;
  municipalityName?: string;
  wardNumber?: number;
  streetAddress?: string;
}

export interface UserProfile {
  user: UserEntity;
  tripAccess?: boolean;
  userAddress?: UserAddress | null;
  vehicleOwnerId?: number | null;
  shipperId?: number | null;
}

export type LoginMethod = "PASSWORD" | "OTP";

export interface FederateRequest {
  username: string;
}

export interface FederateResponse {
  username: string;
  contactNumber?: string;
  email?: string;
  loginMethod: LoginMethod;
  login_method?: LoginMethod;
  emailVerified: boolean;
  isVerified: boolean;
  cancelledOrders: number;
  blockedUntil: string | null;
  maskedContact?: string;
}

export interface LoginRequest {
  username: string;
  password: string;
  rememberMe?: boolean;
}

export interface VerifyOtpRequest {
  username: string;
  otp: string;
  purpose?: "LOGIN" | "REGISTER" | "FORGOT_PASSWORD";
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  idToken?: string;
  expiresInSeconds?: number;
}

export interface AuthSessionPayload {
  tokens: SessionTokens;
  profile: UserProfile;
}

export interface SessionUserSummary {
  userId: number;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  roleName: string;
  isApproved: boolean;
}

export interface BootstrapPayload {
  userProfile: UserProfile;
  unreadNotifications: number;
  pendingVehicleCount: number;
  runtimeConfig: {
    backendDriver: "mock" | "legacy" | "rust";
    wsUrl: string;
    tileUrl: string;
    maxUploadFiles: number;
  };
}
