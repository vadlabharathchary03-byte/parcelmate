export type UserRole =
  | 'resident'
  | 'security'
  | 'delivery'
  | 'society_admin'
  | 'super_admin';

export type SupportedLanguage = 'en' | 'hi';

export type ParcelStatus =
  | 'Registered'
  | 'Received at Gate'
  | 'Awaiting Resident Action'
  | 'Self Pickup Selected'
  | 'Delivery Scheduled'
  | 'Assigned to Staff'
  | 'Collected by Delivery Staff'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Self Collected'
  | 'Delivery Failed'
  | 'Rescheduling Required'
  | 'Unclaimed'
  | 'Damaged'
  | 'Under Review';

export type DeliveryMethod = 'undecided' | 'doorstep' | 'self_pickup';

export type ParcelSize = 'Small' | 'Medium' | 'Large' | 'Oversized';

export type ParcelCondition = 'Intact' | 'Slightly Scuffed' | 'Damaged' | 'Opened / Wet';

export type AlertLevel = 'green' | 'yellow' | 'orange' | 'red';

export interface AuthUser {
  id: string;
  email: string;
  mobile: string;
  fullName: string;
  role: UserRole;
  societyId: string | null;
  societyName?: string | null;
  societyCode?: string | null;
  towerId?: string | null;
  towerName?: string | null;
  flatId?: string | null;
  flatNumber?: string | null;
  avatarUrl?: string | null;
  languagePreference: SupportedLanguage;
  status: 'active' | 'pending_approval' | 'suspended';
  isDemo: boolean;
  vacationMode?: boolean;
  preferredDeliverySlot?: string | null;
  shiftName?: string | null;
  vehicleInfo?: string | null;
  staffCode?: string | null;
  staffPhotoUrl?: string | null;
}

export interface Society {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  address: string;
  pincode: string;
  totalFlats: number;
  status: 'active' | 'pending_approval' | 'suspended';
  subscriptionPlanId: string;
  planName?: string;
  gateLocationLabel: string;
  selfPickupHours: string;
  maxHoldingHours: number;
  reminderScheduleHours: number[];
  quietHoursStart: string;
  quietHoursEnd: string;
  residentServiceBillingEnabled: boolean;
  createdAt: string;
}

export interface EligibilityRules {
  societyId: string;
  maxSize: ParcelSize;
  maxWeightKg: number;
  allowedCategories: string[];
  restrictedCategories: string[];
  codAllowed: boolean;
  codLimitInr: number;
  maxHoldingHours: number;
  doorstepEligibleSizes: ParcelSize[];
  selfPickupEligibleSizes: ParcelSize[];
  specialHandlingNote: string;
}

export interface ParcelPhoto {
  id: string;
  parcelId: string;
  photoType: 'registration' | 'damage' | 'handover' | 'pod';
  fileName: string;
  url: string;
  caption: string;
  uploadedById: string;
  uploadedByName: string;
  uploadedByRole: UserRole;
  createdAt: string;
}

export interface ParcelStatusEvent {
  id: string;
  parcelId: string;
  status: ParcelStatus;
  description: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  photoId?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface Parcel {
  id: string;
  parcelCode: string;
  qrToken: string;
  societyId: string;
  societyName?: string;
  towerId: string;
  towerName: string;
  flatId: string;
  flatNumber: string;
  floorNumber?: number;
  residentId: string;
  residentName: string;
  residentMobile?: string;
  courierCompany: string;
  trackingNumber: string;
  senderName: string;
  category: string;
  isCod: boolean;
  codAmount: number;
  parcelSize: ParcelSize;
  weightKg: number;
  storageLocation: string;
  condition: ParcelCondition;
  notes: string;
  status: ParcelStatus;
  deliveryMethod: DeliveryMethod;
  eligibleDoorstep: boolean;
  eligibleSelfPickup: boolean;
  eligibilityFlagReason?: string | null;
  scheduledDate?: string | null;
  scheduledSlot?: string | null;
  deliveryInstructions?: string | null;
  assignedStaffId?: string | null;
  assignedStaffName?: string | null;
  currentCustodian: string;
  registeredById: string;
  registeredByName: string;
  arrivedAt: string;
  deliveredAt?: string | null;
  holdingHours: number;
  alertLevel: AlertLevel;
  lastReminderLevel: number;
  failureReason?: string | null;
  residentRating?: number | null;
  residentFeedback?: string | null;
  photos: ParcelPhoto[];
  timeline?: ParcelStatusEvent[];
  activeOtpPreview?: string | null;
  pickupQrCodeDataUrl?: string | null;
  collectionDeadlineAt?: string | null;
  invoiceAttached?: boolean;
}

export interface NotificationItem {
  id: string;
  userId: string;
  societyId: string | null;
  parcelId: string | null;
  category: 'parcel' | 'delivery' | 'unclaimed' | 'invoice' | 'complaint' | 'system';
  channel: 'in_app' | 'email' | 'whatsapp';
  title: string;
  message: string;
  language: SupportedLanguage;
  deliveryStatus: 'delivered' | 'not_configured' | 'failed' | 'skipped_consent' | 'queued';
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappConsent: boolean;
  smsEnabled: boolean;
  parcelArrivalAlerts: boolean;
  deliveryUpdates: boolean;
  unclaimedReminders: boolean;
  invoiceAlerts: boolean;
  preferredLanguage: SupportedLanguage;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  societyId: string;
  societyName: string;
  residentId?: string | null;
  residentName?: string | null;
  invoiceType: 'subscription' | 'resident_service';
  billingAddress: string;
  gstin: string;
  billingPeriod: string;
  planName: string;
  subtotalInr: number;
  gstRatePercent: number;
  taxInr: number;
  totalInr: number;
  paymentStatus: 'paid' | 'pending' | 'overdue';
  invoiceDate: string;
  dueDate: string;
  paidAt?: string | null;
  paymentReference?: string | null;
  isDemoPricing: boolean;
}

export interface SubscriptionPlan {
  id: string;
  code: 'basic' | 'standard' | 'premium';
  name: string;
  nameHi: string;
  tagline: string;
  taglineHi: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  maxFlats: number;
  features: string[];
  featuresHi: string[];
  isPopular: boolean;
  isDemoPricing: boolean;
}

export interface ComplaintItem {
  id: string;
  societyId: string;
  parcelId?: string | null;
  parcelCode?: string | null;
  residentId: string;
  residentName: string;
  flatNumber: string;
  category: string;
  subject: string;
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  resolutionNotes?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface IntegrationStatus {
  smtpConfigured: boolean;
  smtpHost?: string;
  smtpFrom?: string;
  whatsappConfigured: boolean;
  whatsappPhoneId?: string;
  lastCheckedAt: string;
}

export interface StaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  email: string;
  mobile: string;
  roleCode: 'security' | 'delivery' | 'society_admin';
  staffType: string;
  societyId: string;
  societyName: string;
  status: 'active' | 'pending_approval' | 'suspended';
  isOnDuty: boolean;
  shiftName: string;
  vehicleInfo?: string | null;
  assignedGate?: string | null;
  department?: string | null;
  joiningDate?: string | null;
  emergencyContact?: string | null;
  idProofLast4?: string | null;
  monthlySalaryInr: number;
  salaryStatus: 'paid' | 'pending';
  lastSalaryPaidAt?: string | null;
  photoUrl: string | null;
  activeLeaveToday?: boolean;
  pendingLeavesCount?: number;
}

export interface StaffLeaveRequest {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  staffRole: string;
  staffPhotoUrl: string | null;
  staffStatus: 'active' | 'pending_approval' | 'suspended';
  societyId: string;
  societyName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedByName?: string | null;
  reviewerNotes?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface StaffSalaryPayment {
  id: string;
  staffId: string;
  staffCode: string;
  staffName: string;
  societyName: string;
  payMonth: string;
  baseSalaryInr: number;
  bonusInr: number;
  deductionsInr: number;
  netPaidInr: number;
  paymentReference: string;
  paidAt: string;
}

