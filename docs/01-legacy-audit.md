# 01 — LODBOD Legacy Frontend Audit (`Lodbod_web-prod`)

**Audited Legacy Repository (Read-Only):** `c:\Users\Asus\Desktop\Lodbod Web\Lodbod_web-prod\Lodbod_web-prod`  
**Audit Date:** 2026-12-25  
**Legacy Stack:** Create React App (`react-scripts@5.0.1`), React `19.3.0`, TypeScript `5.3.3` (dep) / `5.1.3` (devDep), Ant Design `5.12.2`, Redux Toolkit `2.0.1`, `inversify-sugar@0.5.9`, `react-router-dom@6.20.1`, `axios@1.6.2`, `socket.io-client@4.7.2`, `leaflet@1.9.4` + `react-leaflet@4.2.1`, `firebase@10.12.1`.

---

## 1. Complete Route Inventory & Routing Defects

Legacy routes are aggregated in `src/core/presentation/config/RouteConfig.ts` across five route modules and rendered client-side by `src/core/presentation/navigation/types/RootNavigator.tsx`. Across all five modules (§1.1–1.5) there are **147 route table entries** (**141 unique non-wildcard paths** across **142** non-wildcard rows since `/` appears in both public and restricted modules, plus **5 `*` catch-all entries**; additionally `/vehicle-Checklist-report` is registered twice in `restrictedUserRoutes.ts`).

### 1.1 Public Routes (`src/user/presentation/routes/userRoutes.ts`)

| Path | Legacy Component | Notes / Legacy Defects |
| :--- | :--- | :--- |
| `/` | `src/user/presentation/pages/Login/index.tsx` -> `Login.tsx` | Calls `AuthStorage.removeSession()` on mount; dual-step login (`auth/federate` -> `auth/login` or `/verifyNumber`). |
| `/register` | `src/user/presentation/pages/Signup/index.tsx` | Reads `location.state?.userType` (`"shipper"` \| `"vehicle-owner"`). Direct URL navigation renders `"Invalid user type"`. |
| `/verifyEmail` | `src/user/presentation/components/VerifyEmail.tsx` | Reads `location.state?.username` or `?hashValue=`. |
| `/verifyNumber` | `src/user/presentation/components/VerifyNumber.tsx` | Reads `location.state?.fromLogin` & `location.state?.method`; reads `user.contactNumber` from Redux. |
| `/verifyUsername` | `src/user/presentation/components/ForgotPassword/VerifyUsername.tsx` | Password reset OTP verification. |
| `/forgotPassword` | `src/user/presentation/components/ForgotPassword/ForgotPassword.tsx` | Sends reset OTP via `userThunks.sendCode`. |
| `/resetPassword` | `src/user/presentation/components/ForgotPassword/PasswordReset.tsx` | Sets new password after OTP verification. |
| `/setPassword` | `src/user/presentation/components/Login/SetPassword.tsx` | First-login password setup; manually writes `localStorage` tokens after `auth/refresh`. |
| `/privacy-policy` | `src/user/presentation/components/PrivacyPolicy/PrivacyPolicy.tsx` | Static/CMS privacy policy view (also duplicated inside Settings tab). |
| `*` | `src/core/presentation/pages/NotFound.tsx` | Catch-all 404. |

### 1.2 Restricted Routes — User, Admin, Onboarding, Contracts, Reports (`src/user/presentation/routes/restrictedUserRoutes.ts`)

| Path | Legacy Component | Permission Gate (`permission[]` / `role`) | Notes |
| :--- | :--- | :--- | :--- |
| `/` | `src/user/presentation/pages/Dashboard/index.tsx` | `["*"]` | Role-switches via `DashboardHeader.tsx` (`SHIPPER`, `VEHICLE_OWNER`, `SUPER_ADMIN`, `STAFF_*`). |
| `/user-profile` | `src/user/presentation/pages/ProfileInformation/index.tsx` | `["*"]` | Shipper/Vehicle Owner full profile & company info. |
| `/profile` | `src/user/presentation/pages/UserProfile/ProfilePage.tsx` | `["*"]` | Basic profile view (also rendered in Settings `myProfile` tab). |
| `/additional-information` | `src/user/presentation/components/AdditionalInformation/AdditionalInfoParent.tsx` | `["profile:update"]`, `role: "shipper"` | Multi-step Shipper onboarding; hides sidebar in `RootNavigator`. |
| `/additional-information-vehicle-owner` | `src/user/presentation/components/AdditionalInformationVehicleOwner/AdditionalInfoParent.tsx` | `["profile:update"]`, `role: "vehicle_owner"` | Multi-step Vehicle Owner onboarding; hides sidebar. |
| `/settings` | `src/user/presentation/pages/Setting/index.tsx` | `["*"]` | Tabbed via `?tab=...`: `myProfile`, `password`, `vehicleTypeConfig`, `vehicleStatusConfig`, `generateHash`, `speed`, `transactionFee`, `estimatedPrice`, `notificationSchedule`, `subscription`, `orderMatchingCriteria`, `cancellationPolicy`, `paymentCommission`, `privacyPolicy`, `faq`, `socialMedia`, `customerSupport`. |
| `/users` | `src/user/presentation/pages/PlatformAdmin/index.tsx` | `["user:list_all"]` | Platform Admins (or Shipper Staff when `isShipper`/`isStaff`). |
| `/users/create` | `src/user/presentation/components/PlatformAdmin/create/index.tsx` | `["user:create"]` | Create user/staff/admin. |
| `/users/edit/:id` | `src/user/presentation/components/PlatformAdmin/edit/index.tsx` | `["user:update"]` | Edit user/staff/admin. |
| `/users/details/:id` | `src/user/presentation/components/PlatformAdmin/view/index.tsx` | `["user:detail"]` | View user details. |
| `/roles` | `src/user/presentation/components/Roles&Permissions/RolesList.tsx` | `["role:list_all"]` | List custom roles. |
| `/roles/create` | `src/user/presentation/components/Roles&Permissions/Create/index.tsx` | `["role:create"]` | Create custom role. |
| `/roles/permissions/:id` | `src/user/presentation/components/Roles&Permissions/RolesPermissions.tsx` | `["*"]` | Assign permissions to role. |
| `/driver` | `src/user/presentation/components/Driver/ListDriver/ListDriver.tsx` | `["driver:list", "driver:list_all"]` | Driver directory. |
| `/driver/create` | `src/user/presentation/components/Driver/CreateEditDriver/CreateDriver.tsx` | `["driver:create"]` | Create driver + KYC docs. |
| `/driver/edit/:id` | `src/user/presentation/components/Driver/CreateEditDriver/EditDriver.tsx` | `["driver:update"]` | Edit driver. |
| `/driver/details/:id` | `src/user/presentation/components/Driver/DriverDetails/index.tsx` | `["driver:detail"]` | Driver detail & assigned vehicle. |
| `/shipper` | `src/user/presentation/components/Shipper/ListShipper/ListShipper.tsx` | `["shipper:list_all"]` | Shipper directory. |
| `/shipper/create` | `src/user/presentation/components/Shipper/CreateEditShipper/CreateShipper.tsx` | `["shipper:create"]` | Create shipper. |
| `/shipper/edit/:id` | `src/user/presentation/components/Shipper/CreateEditShipper/EditShipper.tsx` | `["shipper:update"]` | Edit shipper. |
| `/shipper/details/:id` | `src/user/presentation/components/Shipper/ShipperDetails/index.tsx` | `["shipper:detail"]` | Shipper detail & contract history. |
| `/vehicle-owner` | `src/user/presentation/pages/VehicleOwner/index.tsx` | `["vehicle_owner:list_all"]` | Vehicle Owner directory. |
| `/vehicle-owner/create` | `src/user/presentation/components/VehicleOwner/CreateEditVehicleOwner/CreateVehicleOwner.tsx` | `["vehicle_owner:create"]` | Create vehicle owner. |
| `/vehicle-owner/edit/:id` | `src/user/presentation/components/VehicleOwner/CreateEditVehicleOwner/EditVehicleOwner.tsx` | `["vehicle_owner:update"]` | Edit vehicle owner. |
| `/vehicle-owner/details/:id` | `src/user/presentation/components/VehicleOwner/VehicleOwnerDetails/index.tsx` | `["vehicle_owner:detail"]` | Vehicle owner detail, vehicles, points. |
| `/live-tracking` | `src/user/presentation/pages/LiveTracking/index.tsx` | `["*"]` | Socket.IO + Leaflet live fleet tracking. |
| `/tqms-vehicle-owner` | `src/user/presentation/components/TQMS/VehicleOwner.tsx` | `["tqms:list_all"]` | TQMS pending vehicle owners. |
| `/tqms-pending-vehicle-all` | `src/user/presentation/components/TQMS/TQMSPendingVehicle.tsx` | `["vehicle:list_all"]` | TQMS pending vehicles. |
| `/lodbod-pending-vehicle` | `src/user/presentation/components/TQMS/LoadBoardPendingVehicle.tsx` | `["vehicle:list_all"]` | LoadBoard admin-approval pending vehicles. |
| `/tqms-vehicle` | `src/user/presentation/components/TQMS/Vehicle.tsx` | `["*"]` | TQMS vehicles view. |
| `/pending-vehicle` | `src/user/presentation/components/TQMS/VehicleOfVehicleOwner.tsx` | `["*"]` | Vehicle owner's pending vehicles. |
| `/vehicle-details/:id` | `src/user/presentation/components/TQMS/VehicleDetails.tsx` | `["*"]` | TQMS vehicle detail modal/page. |
| `/pending/vehicle-details/:id` | `src/user/presentation/components/TQMS/PendingVehicleDetails.tsx` | `["*"]` | Pending vehicle details tabs. |
| `/rejected-vehicle` | `src/user/presentation/components/TQMS/RejectedVehicle.tsx` | `["*"]` | Rejected vehicles. |
| `/declined-vehicle` | `src/user/presentation/components/TQMS/DeclinedVehicle.tsx` | `["*"]` | Declined vehicles. |
| `/edit-requested-vehicle` | `src/user/presentation/components/TQMS/EditRequestedVehicle.tsx` | `["*"]` | Edit-requested vehicles. |
| `/tqms-driver` | `src/user/presentation/components/TQMS/Driver.tsx` | `["tqms:list_all"]` | TQMS pending drivers. |
| `/approval` | `src/user/presentation/pages/Approval/Approval.tsx` | `["*"]` | Vehicle owner onboarding approval view. |
| `/awaiting-approval-vehicle` | `src/user/presentation/components/PlatformAdmin/reports/AwaitingApprovalVehicle.tsx` | `["*"]` | Awaiting approval vehicle report. |
| `/awaiting-admin-approval-vehicle` | `src/user/presentation/pages/AwaitingAdminApproval/AwaitingAdminApproval.tsx` | `["*"]` | Awaiting admin approval vehicle page. |
| `/awaiting-account-approval` | `src/user/presentation/components/PlatformAdmin/reports/AwaitingAccountApproval.tsx` | `["account_approval:list_all"]` | Pending account approvals. |
| `/contract` | `src/user/presentation/pages/Contract/index.tsx` | `["*"]` | Contracts list. |
| `/add/contract/:type` | `src/user/presentation/pages/Contract/AddContract.tsx` | `["*"]` | Add contract by type. |
| `/contract-details/:id` | `src/user/presentation/components/Contract/ContractEdit/index.tsx` | `["*"]` | Contract detail/edit. |
| `/digital-contract` | `src/user/presentation/pages/DigitalContract/index.tsx` | `["*"]` | Digital contract list/editor. |
| `/add/digital-contract` | `src/user/presentation/pages/DigitalContract/AddDigitalContract.tsx` | `["*"]` | Add digital contract (`react-quill-new`). |
| `/fixed-vehicle-contract` | `src/user/presentation/pages/FixedVehicleContract/index.tsx` | `["*"]` | Fixed vehicle contracts. |
| `/add/fixed-vehicle-contract` | `src/user/presentation/pages/FixedVehicleContract/AddFixedVehicleContract.tsx` | `["*"]` | Add fixed vehicle contract. |
| `/edit/fixed-vehicle-contract` | `src/user/presentation/pages/FixedVehicleContract/AddFixedVehicleContract.tsx` | `["*"]` | Edit fixed vehicle contract (no `:id` param — relied on router state). |
| `/variable-vehicle-contract` | `src/user/presentation/pages/VariableVehicleContract/index.tsx` | `["*"]` | Variable vehicle contracts. |
| `/add/variable-vehicle-contract` | `src/user/presentation/pages/VariableVehicleContract/AddVariableVehicleContract.tsx` | `["*"]` | Add variable vehicle contract. |
| `/edit/variable-vehicle-contract` | `src/user/presentation/pages/VariableVehicleContract/AddVariableVehicleContract.tsx` | `["*"]` | Edit variable vehicle contract. |
| `/promotions` | `src/user/presentation/pages/Promitions/index.tsx` | `["*"]` | Promo codes list (folder typo `Promitions`). |
| `/promotion/create` | `src/user/presentation/pages/Promitions/AddPromotion.tsx` | `["promotion_code:create"]` | Create promo code. |
| `/promotion/update/:id` | `src/user/presentation/pages/Promitions/UpdatePromotion.tsx` | `["promotion_code:update"]` | Update promo code. |
| `/promotion/view/:id` | `src/user/presentation/pages/Promitions/ViewPromotion.tsx` | `["promotion_code:list_all"]` | View promo code. |
| `/tutorial-content` | `src/user/presentation/components/Content/Tutorial.tsx` | `["tutorial_content:list_all"]` | Tutorial videos/content. |
| `/tutorial-content/create` | `src/user/presentation/components/Content/Create/CreateTutorialContent.tsx` | `["tutorial_content:create"]` | Create tutorial content. |
| `/tutorial-content/edit/:id` | `src/user/presentation/components/Content/Edit/EditTutorialContent.tsx` | `["tutorial_content:update"]` | Edit tutorial content. |
| `/promotional-content` | `src/user/presentation/components/Content/Promotion.tsx` | `["promotion_content:list_all"]` | Promotional content. |
| `/promotional-content/create` | `src/user/presentation/components/Content/Create/CreatePromotionalContent.tsx` | `["promotion_content:create"]` | Create promotional content. |
| `/promotional-content/edit/:id` | `src/user/presentation/components/Content/Edit/EditPromotionalContent.tsx` | `["promotion_content:update"]` | Edit promotional content. |
| `/subscription-plans/details/:id` | `src/user/presentation/components/Subscription/Details/SubscriptionPlanDetails.tsx` | `["*"]` | Subscription plan details. |
| `/point/payment-completed` | `src/core/presentation/pages/PaymentCompleted/index.tsx` | `["*"]` | Point purchase payment callback (`?TXNID=` or `?validationTraceId=`). |
| `/point-report` | `src/user/presentation/components/VehicleOwner/reports/PointPurchaseReport.tsx` | `["*"]` | Point transaction & purchase modal. |
| `/refund` | `src/user/presentation/pages/Refund/index.tsx` | `["*"]` | Point refund request/info page. |
| `/payment-commission/detail/:id` | `src/user/presentation/components/PaymentCommission/PaymentCommissionDetail.tsx` | `["payment_commission:detail"]` | Payment partner commission detail. |
| `/payment-commission/edit/:id` | `src/user/presentation/components/PaymentCommission/PaymentCommissionUpdate.tsx` | `["payment_commission:update"]` | Payment partner commission edit. |
| `/vehicle-owner-report` | `src/user/presentation/components/PlatformAdmin/reports/VehicleOwnerReport.tsx` | `["*"]` | Admin Vehicle Owner report + XLSX export. |
| `/driver-report` | `src/user/presentation/components/PlatformAdmin/reports/DriverReport.tsx` | `["*"]` | Admin Driver report. |
| `/vehicle-report` | `src/user/presentation/components/PlatformAdmin/reports/VehicleReport.tsx` | `["*"]` | Admin Vehicle report. |
| `/expiry-report` | `src/user/presentation/components/VehicleOwner/reports/ExpiryReport.tsx` | `["*"]` | Vehicle Owner document expiry report. |
| `/vehicle-history` | `src/user/presentation/components/VehicleOwner/reports/VehicleLogHistory.tsx` | `["*"]` | Vehicle Owner log history. |
| `/GPS-report` | `src/user/presentation/components/VehicleOwner/reports/GPSReport.tsx` | `["*"]` | Vehicle Owner GPS report (mixed-case URL). |
| `/trip-report` | `src/user/presentation/components/VehicleOwner/reports/TripReports.tsx` | `["*"]` | Vehicle Owner trip report. |
| `/driver-reports` | `src/user/presentation/components/VehicleOwner/reports/DriverReports.tsx` | `["*"]` | Vehicle Owner driver report. |
| `/vehicle-Checklist-report` | `src/user/presentation/components/PlatformAdmin/reports/VehicleChecklist.tsx` | `["*"]` | **Registered twice** in `restrictedUserRoutes.ts` (lines 90 & 95). |
| `/user-log-report` | `src/user/presentation/components/PlatformAdmin/reports/UserLogReport.tsx` | `["*"]` | User log report. |
| `/user-delete-request-report` | `src/user/presentation/components/PlatformAdmin/reports/UserDeleteRequestReport.tsx` | `["account_deletion_request:list_all"]` | Account deletion requests. |
| `/declined-vehicle-report` | `src/user/presentation/components/PlatformAdmin/reports/DeclinedVehiclesReport.tsx` | `["*"]` | Declined vehicle report. |
| `/edit-request-vehicle-report` | `src/user/presentation/components/PlatformAdmin/reports/EditRequestVehicleReport.tsx` | `["*"]` | Edit request vehicle report. |
| `/server-logs-report` | `src/user/presentation/components/PlatformAdmin/reports/ServerLogsReport.tsx` | `["*"]` | LODBOD-TQMS sync logs report. |
| `/shipment-tracking-report` | `src/user/presentation/components/PlatformAdmin/reports/ShipmentReport/ShipmentTrackingReport.tsx` | `["shipment_tracking_report:list_all"]` | Shipment tracking report. |
| `/shipment-calender` | `src/user/presentation/components/PlatformAdmin/reports/ShipmentReport/ShipmentCalenderReport/ShipmentCalender.tsx` | `["shipment_calendar_report:list_all"]` | Shipment calendar (BS/AD; legacy spelling `calender`). |
| `/shipment-dispatch` | `src/user/presentation/components/PlatformAdmin/reports/ShipmentReport/ShipmentDispatch.tsx` | `["shipment_dispatch_report:list_all"]` | Shipment dispatch report. |
| `/blocked-user-report` | `src/user/presentation/pages/BlockedUser/index.tsx` | `["report:list_all"]` | Blocked users & unlock cooling period. |
| `*` | `src/core/presentation/pages/NotFound.tsx` | `["*"]` | Catch-all inside `restrictedUserRoutes.ts`. |

### 1.3 Order Routes (`src/order/presentation/routes/OrderRoutes.ts`)

| Path | Legacy Component | Permission Gate | Notes |
| :--- | :--- | :--- | :--- |
| `/orders` | `src/order/presentation/pages/OrderProcessing/index.tsx` | `["bid_request:list_all", "bid_request:list", "bid_request:create", "bid_request:update", "bid_request:detail"]` | Role-dispatches Shipper Order Processing vs Vehicle Owner Order & Bids (`OrderAndBids/index.tsx`). |
| `/orders/create` | `src/order/presentation/components/createPageI/OrderProcessingMain.tsx` | `["bid_request:create"]` | 3-step order creation + draft resume (`?orderId=&action=`). |
| `/orders/create/csv` | `src/order/presentation/components/createPageI/RequestByExcel.tsx` | `["bid_request:create"]` | Bulk order creation via Excel/CSV upload (`order/upload`). |
| `/orders/create/table` | `src/order/presentation/components/createPageI/OrderByTable.tsx` | `["bid_request:create"]` | Tabular bulk order creation (`order/create`). |
| `/order/detail/:id` | `src/order/presentation/components/BIds/BidHistoryViewPostPayment.tsx` | `["order:detail", "bid_request:detail"]` | Post-payment order detail. |
| `/orders/bid-requests` | `src/order/presentation/pages/Bids/index.jsx` | `["bid_request:list_all"]` | Admin bid requests list. |
| `/orders/bid-requests/:id` | `src/order/presentation/pages/Bids/Bids.tsx` | `["bid_request:detail", "order:detail"]` | Bid requests for an order. |
| `/orders/history/:id` | `src/order/presentation/components/BIds/BidHistoryView.tsx` | `["bid_request:detail", "order:detail"]` | **Fragile:** crashes/empty if `location.state.bidRequestId` is missing. |
| `/orders/bid-details/:id` | `src/fleet/presentation/components/OrderAndBids/OrderDetails.tsx` | `["bid_request:detail"]` | Vehicle Owner view of bid request details. |
| `/order` | `src/order/presentation/pages/Order/index.tsx` | `["order:detail", "order:list_all", "order:list", "order:create"]` | Orders list (New / In Progress / Completed / Cancelled / Draft). |
| `/order/details/:orderType/:orderId` | `src/order/presentation/pages/Order/OrderDetails.tsx` | `["bid_request:detail", "order:detail"]` | Order details by `orderType` (`new`, `draft`, `inprogress`, `completed`, `cancelled`). |
| `/orders/expired-request/:id` | `src/order/presentation/pages/ExpireRequest/index.tsx` | `["bid_request:detail", "order:detail"]` | Expired request & extend-expiry action. |
| `/order-cancel` | `src/order/presentation/pages/Bids/CancelledOrders.tsx` | `["re_bid:list_all"]` | Cancelled paid bids / re-bid management. |
| `/refund-request` | `src/order/presentation/pages/RefundRequest/index.tsx` | `["refund_policy:list_all"]` | Tabs: Transaction Cancellation, Subscription Cancellation, Point Refund. |
| `/transaction-payment/payment-completed` | `src/core/presentation/pages/PaymentCompleted/index.tsx` | `["*"]` | Transaction payment verification callback. |
| `*` | `src/core/presentation/pages/NotFound.tsx` | `["*"]` | Duplicate `*` catch-all (order in `RouteConfig.ts` matters). |

### 1.4 Fleet Routes (`src/fleet/presentation/routes/fleetRoutes.ts`)

| Path | Legacy Component | Permission Gate | Notes |
| :--- | :--- | :--- | :--- |
| `/vehicle-category` | `src/fleet/presentation/pages/VehicleCategory/index.tsx` | `["vehicle_category:list_all"]` | Vehicle categories list. |
| `/vehicle-category/create` | `src/fleet/presentation/components/VehicleCategory/CreateEditVehicleCategory.tsx` | `["vehicle_category:create"]` | Create category. |
| `/vehicle-category/edit/:id` | `src/fleet/presentation/components/VehicleCategory/EditVehicleCategory.tsx` | `["vehicle_category:update"]` | Edit category. |
| `/vehicle-category/details/:id` | `src/fleet/presentation/components/VehicleCategory/DetailVehicleCategory.tsx` | `["vehicle_category:detail"]` | Detail category. |
| `/vehicle-type` | `src/fleet/presentation/pages/VehicleType/index.tsx` | `["vehicle_category:list_all"]` | Vehicle types list. |
| `/vehicle-type/create` | `src/fleet/presentation/components/VehicleType/CreateEditVehicleType.tsx` | `["vehicle_category:create"]` | Create vehicle type. |
| `/vehicle-type/edit/:id` | `src/fleet/presentation/components/VehicleType/EditVehicleType.tsx` | `["vehicle_category:update"]` | Edit vehicle type. |
| `/vehicle-type/details/:id` | `src/fleet/presentation/components/VehicleType/DetailVehicleType.tsx` | `["vehicle_category:detail"]` | Detail vehicle type. |
| `/vehicle` | `src/fleet/presentation/pages/Vehicle/index.tsx` | `["vehicle:list", "vehicle:list_all"]` | Vehicles list + Contract Vehicle tab. |
| `/vehicle/create` | `src/fleet/presentation/components/Vehicles/createEdit/CreateVehicles.tsx` | `["vehicle:create"]` | Create vehicle + documents. |
| `/vehicle/edit/:id` | `src/fleet/presentation/components/Vehicles/createEdit/EditVehicles.tsx` | `["vehicle:update"]` | Edit vehicle. |
| `/vehicle/details/:id` | `src/fleet/presentation/components/Vehicles/details/index.tsx` | `["vehicle:detail"]` | Vehicle details, owner, docs, subscription plan tabs. |
| `/vehicle/subscription-plan/:id` | `src/fleet/presentation/components/Vehicles/SubscriptionPlan/index.tsx` | `["vehicle:detail"]` | Select/upgrade vehicle subscription plan + ConnectIPS/NepalPay modal. |
| `/vehicle/subscription-plan/payment-completed` | `src/core/presentation/pages/PaymentCompleted/index.tsx` | `["*"]` | Subscription payment callback. |
| `/subscriptions` | `src/fleet/presentation/pages/Subscriptions/index.tsx` | `["vehicle:list_all"]` | Admin subscriptions overview. |
| `/trip` | `src/fleet/presentation/pages/Trips/index.tsx` | `["trip:list_all", "trip:list"]` | Active/created trips list. |
| `/completed-trip` | `src/fleet/presentation/pages/CompletedTrips/index.tsx` | `["trip:list_all", "trip:list"]` | Completed trips list. |
| `/trip-schedule` | `src/fleet/presentation/pages/ScheduleTrip/index.tsx` | `["trip:list"]` | Vehicle owner scheduled trips calendar. |
| `/trip/create` | `src/fleet/presentation/components/Trips/createEdit/createTrip.tsx` | `["trip:create"]` | Create trip. |
| `/trip/edit/:id` | `src/fleet/presentation/components/Trips/edit/index.tsx` | `["trip:update"]` | Edit trip. |
| `/trip/details/:id` | `src/fleet/presentation/components/Trips/details/index.tsx` | `["trip:detail"]` | Trip details + route map + docs + vehicle change. |
| `/vehicle-shift-requests` | `src/fleet/presentation/pages/VehicleShiftRequests/index.tsx` | `["vehicle_shift:list_all"]` | Vehicle shift/change requests list. |
| `/vehicle-shift-requests/details/:id` | `src/fleet/presentation/components/VehicleShiftRequests/details/VehicleShiftRequestDetails.tsx` | `["vehicle_shift:detail"]` | Shift request details. |
| `/virtual-checkpoint` | `src/fleet/presentation/pages/VirtualCheckpoint/index.tsx` | `["*"]` | Virtual checkpoints list + Leaflet map. |
| `/virtual-checkpoint/create` | `src/fleet/presentation/components/VirtualCheckpoint/CreateEditVirtualCheckpoint.tsx` | `["*"]` | Create virtual checkpoint. |
| `/virtual-checkpoint/edit/:id` | `src/fleet/presentation/components/VirtualCheckpoint/EditVirtualCheckpoint.tsx` | `["*"]` | Edit virtual checkpoint. |
| `/shipment-tracking` | `src/fleet/presentation/components/OrderAndBids/ShipmentTracking.tsx` | `["shipment_tracking:list_all"]` | Shipper/Staff live shipment tracking map + Socket.IO. |
| `/payment-report` | `src/fleet/presentation/pages/PaymentReport/PaymentReport.tsx` | `["report:list_all"]` | Subscription & Transaction payment logs. |
| `/payment-commission-report` | `src/fleet/presentation/pages/PaymentCommissionReport/PaymentCommisionReport.tsx` | `["payment_commission:list_all"]` | Payment commission report. |
| `*` | `src/core/presentation/pages/NotFound.tsx` | `["*"]` | Duplicate `*` catch-all. |

### 1.5 Notification Routes (`src/notifications/presentation/routes/notificationRoutes.ts`)

| Path | Legacy Component | Permission Gate | Notes |
| :--- | :--- | :--- | :--- |
| `/customized-notifications-shipper` | `src/notifications/presentation/pages/CustomizeNotification/ShipperNotification.tsx` | `["*"]` | Custom notification composer for Shippers. |
| `/customized-notifications-driver` | `src/notifications/presentation/pages/CustomizeNotification/DriverNotification.tsx` | `["*"]` | Custom notification composer for Drivers. |
| `/customized-notifications-vehicle-owner` | `src/notifications/presentation/pages/CustomizeNotification/VehicleOwnerNotification.tsx` | `["*"]` | Custom notification composer for Vehicle Owners. |
| `*` | `src/core/presentation/pages/NotFound.tsx` | `["*"]` | Duplicate `*` catch-all. |

### 1.6 Duplicate Keys & Route Structural Defects
- **Duplicate Route Registration:** `/vehicle-Checklist-report` is registered twice in `restrictedUserRoutes.ts` (lines 90 & 95).
- **Duplicate `*` Wildcards:** Five separate `*` routes across `userRoutes`, `restrictedUserRoutes`, `OrderRoutes`, `fleetRoutes`, and `notificationRoutes`.
- **Duplicate Sidebar Menu Keys (`Sidebar.tsx`):** `"25"` (Vehicle & Contract), `"16"` (Edit Requested & Vehicle Type), `"31"` (Vehicle Log History & LODBOD TQMS Sync), and `"46"` (Canceled Bids & Pending Vehicle), causing Ant Design `Menu` highlight and sub-menu expansion glitches.

---

## 2. Authentication, Session & RBAC Security Defects

1. **XSS-Accessible `localStorage` Tokens (`AuthTokenService.ts`):** `accessToken`, `idToken`, `refreshToken`, `fcmToken`, `cancelledOrdersCount`, and `cancelledOrdersWarningClosed` live in `window.localStorage`. Over 20 components read `localStorage.getItem("accessToken")` directly for manual `axios.get` calls instead of using `ApiService`.
2. **`isTokenExpired` Seconds-vs-Milliseconds Bug (`AuthTokenService.ts`):**
   ```ts
   const decodedToken = jwtDecode<JwtPayload>(accessToken);
   return decodedToken?.exp && decodedToken.exp < Date.now();
   ```
   JWT `exp` is in **Unix seconds** (~`1.7e9`), whereas `Date.now()` is in **milliseconds** (~`1.7e12`). Consequently `isTokenExpired()` **always returns `true`** for any valid JWT.
3. **Refresh Stampede & Broken Queue (`FetchInterceptor.ts`):**
   - `service.interceptors.request` awaits `refreshAccessTokenAfterExpiration()` before **every API request**, triggering a `GET /auth/refresh` call ahead of every single backend call.
   - `isRefreshing`, `failedQueue`, and `processQueue` are declared at module scope but never awaited or populated in the request path, creating parallel refresh stampedes on mount.
   - On `400/404/500/508`, the response interceptor fires `toast.error(...)` and falls through to a second `toast.error("Error Occurred!!")` (double error toast).
4. **Fail-Open `hasPermission()` (`Helper.ts`):**
   ```ts
   if (!!permissions?.length && !!permission?.length) {
     return permission?.includes("*") ? true : permission?.some((p) => permissions.includes(p));
   } else {
     return true; // FAIL-OPEN when permissions array is empty or undefined!
   }
   ```
   Any user whose `permissions` array is empty or failed to load passes every permission check in the UI.
5. **Truthy Initial `userProfile` (`userSlice.ts` + `RootNavigator.tsx`):** `userSlice` initializes `userProfile` to `{ userId: 0, ... }` instead of `null`, so unauthenticated hits to protected routes briefly mount `MainLayout` + `Sidebar` effects before token checks resolve.
6. **Client-Only Permission Cache Typo (`sidebarPermissionsCache.ts`):** Caches permissions in `localStorage` under `sidbarPermissions_${userId}`.

---

## 3. State Management & DI Bloat

| Layer | Legacy Implementation | Findings |
| :--- | :--- | :--- |
| **DI Container** | `inversify-sugar@0.5.9` (`AppModule.ts`, `CoreModule.ts`, `UserModule.ts`, `OrderModule.ts`, `FleetModule.ts`, `NotificationModule.ts`) + `babel-plugin-transform-typescript-metadata` | Heavy decorator/reflect-metadata runtime overhead; ties the app to CRA Babel and blocks Next.js SWC/Turbopack. |
| **Redux Store** | `@reduxjs/toolkit` (`userSlice.ts` 2,513 LOC, `fleetSlice.ts` 1,567 LOC, `orderSlice.ts` 670 LOC, `notificationSlice.ts` 243 LOC) | Nearly 5,000 LOC of monolithic slices storing raw API payloads, duplicate `digitalContract` state (`userSlice` & `orderSlice`), duplicate `messageReceivedFromSocketThunk` (`userSlice` & `fleetSlice`), and action-type typo `"user/lgout"` in `notificationSlice`. |
| **Redux-Saga** | `@redux-saga/core`, `@redux-saga/types` in `package.json` | **0 usages** in `src/` — completely dead dependency. |
| **God-Object Module** | `src/user/` | Houses ~70% of the entire application (Auth, Dashboard, Reports, Contracts, Promotions, Settings, LiveTracking, Drivers, Shippers, Vehicle Owners, TQMS, Refunds). |

---

## 4. Bundle, Dependency & CSS Bloat

### 4.1 Duplicate, Overlapping & Dead `package.json` Dependencies

| Category | Legacy Packages | Observed `src/` Usage | Target Migration Action |
| :--- | :--- | :--- | :--- |
| **Date / Calendar (9 packages)** | `dayjs`, `moment` (listed in `devDependencies`!), `date-fns`, `react-day-picker`, `react-datepicker`, `@sbmdkl/nepali-date-converter`, `nepali-date-converter`, `@sbmdkl/nepali-datepicker-reactjs`, `datepicker-reactjs-nepali` | `dayjs` (117), `moment` (102), `date-fns` (1), `react-day-picker` (4), `nepali-date-converter` (5), `@sbmdkl/nepali-datepicker-reactjs` (5), `@sbmdkl/nepali-date-converter` (1), `react-datepicker` (**0**), `datepicker-reactjs-nepali` (**0**) | Standardized on `dayjs` + `nepali-date-converter` (`NepaliDateInput`). |
| **Maps (4 packages)** | `@react-google-maps/api`, `google-map-react`, `leaflet`, `react-leaflet` | `leaflet` (42), `react-leaflet` (13), Google Maps packages (**0**) | Standardized on `leaflet` + `react-leaflet` (dynamic `ssr: false`). |
| **Export / Archive (3 packages)** | `xlsx`, `jszip`, `file-saver` | `xlsx` (16), `jszip` (**0**), `file-saver` (**0**) | Dropped `jszip`/`file-saver`; lazy client `await import("xlsx")` with `<= 5 MB` / `<= 5,000` row guard. |
| **UI / Styling / Icons (4 packages)** | `antd`, `antd-style`, `react-icons`, `react-toastify` | `antd-style` (**0**), `react-icons` (**0**), `react-toastify` (1 — `FetchInterceptor.ts`) | Removed `antd-style`, `react-icons`, `react-toastify`; use `antd` `App` + `@ant-design/icons` + `@ant-design/nextjs-registry`. |
| **State / DI / Utils / i18n** | `@redux-saga/core`, `@redux-saga/types`, `inversify-sugar`, `lodash`, `i18n-js`, `yup`, `axios` | `@redux-saga/*` (**0**), `inversify-sugar` (18), `lodash` (18 full imports), `i18n-js` (2, hardcoded `"en"`), `yup` (41), `axios` (59) | Replaced with Zustand (`useAppStore`), native JS/TS, typed `src/core/i18n/*`, `zod`, and native `fetch` adapters. |
| **Push / Rich Text / Charts** | `firebase`, `react-quill-new`, `chart.js`, `react-chartjs-2`, `chartjs-plugin-datalabels` | `firebase` (12), `react-quill-new` (17), `chart.js` (7), `react-chartjs-2` (4) | Removed hardcoded FCM SDK coupling; dynamic `ssr: false` for `react-quill-new` & `chart.js`. |

### 4.2 CSS Bloat
- **21 global `.css` files** imported side-effectfully (`src/index.css` 120 LOC + 20 component stylesheets totaling ~889 LOC) plus 20+ `style.tsx` inline style objects.
- `index.css` mutates `.ant-tabs` and forces `.leaflet-container { height: 600px; width: 100%; }` globally.

---

## 5. Complete API, WebSocket & Request Waterfall Audit

### 5.1 Repository Error-Swallowing Defect
Across `UserRepository.ts`, `OrderRepository.ts`, and `FleetRepository.ts`, **60+ catch blocks** execute `catch (error) { Promise.reject(error); }` without `return`, causing rejected API calls to resolve as `undefined` rather than rejecting.

### 5.2 Endpoint Inventory by Domain
- **Auth & Profile:** `POST auth/federate`, `POST auth/login`, `GET auth/refresh`, `POST auth/createotp`, `POST auth/verify-code`, `POST auth/send-code`, `POST auth/verify-email`, `POST auth/verify-reset-password`, `POST auth/reset-password`, `POST auth/password`, `POST auth/user-password`, `PUT auth/login-method`, `POST auth/agree-terms`, `POST auth/user-tc-agree`, `POST auth/shipper-signup`, `POST auth/vehicle-owner-signup`, `GET/PUT auth/profile`, `GET/PUT auth/shippers`, `GET auth/hash`, `POST auth/tqms-hash`, `PUT users/log-out`, `GET users/firstLogin`, `GET users/skip-additional-info`, `PUT users/additional-information/:id`.
- **Users, Roles, Drivers, Shippers, Vehicle Owners:** `GET/POST/PUT/DELETE users/new-user`, `GET users/platform-admin/:id`, `GET/POST/PUT/DELETE users(/:id)`, `GET/POST/PUT/DELETE users/driver`, `GET users/shipper/list`, `GET auth/vehicle-owners(/v2|/v3)`, `POST users/validate-contact`, `PUT users/unique-email`, `PUT users/unique-contact-number`, `GET users/vehicle-owner-contact-number`, `GET/POST users/account-approval(/:id)`, `POST users/trip-access`, `GET users/delete-requested`, `POST users/reject-deletion/:id`, `GET users/contract-history/:id`, `PUT users/contract-owner/:id`, `GET/PUT users/cooling-period(/:id)`, `GET users/reset-cooling-period/:id`, `GET roles/created`, `POST/GET/DELETE roles(/:id)`, `GET roles/permissions`, `PUT roles/assign-permissions`.
- **Dashboard, Content, Promotions & Rules:** `GET dashboard/{vehicle-owner,platform-admin,shipper,staff}`, `GET/POST/PUT/DELETE content(/:id)`, `GET/POST/PUT promotion/promo-code(/:id)`, `POST promotion/send-promo-code/:id`, `POST promotion/validate-promo-code`, `GET promotion/{applicable,applied}-promo-codes`, `GET/POST/PUT/DELETE rule/{distance-based,percentage-based,incremental-based,vehicle-type(/:id),status}`, `GET/POST order/estimate-price`, `GET order/apply-estimated-fare`, `GET/PUT order/matching-criteria(/:id)`.
- **Orders, Bids, Contracts & Refunds:** `GET/POST/PUT/DELETE order(/:id)`, `POST order/create`, `POST order/upload`, `POST order/upload-media`, `GET order/requestandorder`, `GET order/request/{new,accepted}`, `GET order/bid-history`, `GET order/bids`, `GET order/accept-bid/v2/:bidId`, `GET/POST order/bid-request(/:id)`, `POST order/bid-request/cancel`, `GET order/bid-request/{new,accepted,rejected}`, `GET order/bid-vehicles/:id`, `GET order/vehicle-specification/:id`, `PUT order/specification/:id`, `PUT order/identify-vehicle/:orderId`, `PUT order/cancel/:id`, `PUT order/extend-expiry-time/:id`, `GET/PUT order/paid-bid/cancel(/v2)`, `POST order/rebid`, `GET order/location/{pickup,delivery}`, `GET order/vehicle-types`, `PUT order/allow-bid`, `GET/POST order/contract(/:id)`, `GET/POST order/digital-contract(/:id)`, `POST order/digital-contract-acknowledgement`, `PUT order/contract-acknowledge/v2/:id`, `PUT vehicle/contract-vehicle/:id`, `GET vehicle/contract-history/:id`, `GET/PUT order/transaction-policy(/:id)`, `GET order/applicable-policy/:id`, `GET/PUT order/refund-request`, `GET order/shipper/{report,calendar-report,dispatch-report}/v2`.
- **Fleet, Vehicles, Trips, Tracking, TQMS & Geo:** `GET/POST/PUT/DELETE vehicle(/:id)`, `POST vehicle/upload(/v2)`, `POST vehicle/filter`, `POST vehicle/partial-search`, `GET vehicle/vehicle-number`, `GET vehicle/vehicle-locations`, `GET vehicle/get-vehicle(/:id)`, `GET vehicle/get-driver/:id`, `GET/POST vehicle/{unassign-driver,assign-driver}`, `PUT vehicle/transfer-ownership`, `PUT vehicle/vehicle-status/:id`, `POST vehicle/vehicle-action/:id`, `POST vehicle/shift-owner/:id`, `POST vehicle/unique-vehicle-number`, `GET/POST vehicle/speed-limit`, `GET/PUT vehicle/eligible-vehicle-status(/:id)`, `GET/POST/PUT/DELETE vehicle/{vehicle-categories,vehicle-category,vehicle-types,vehicle-type,units,unit}(/:id)`, `GET vehicle/{plate-colors,policy-types,insurance-company,sthaniya}`, `GET vehicle/tqms`, `POST/PUT vehicle/tqms-fleet(/edit/:id)`, `GET vehicle/{tqms-vehicle,tqms/vehicle}/:id`, `POST vehicle/vehicle-approval`, `GET/POST users/tqms-user`, `GET vehicle/{rejected-data,vehicle-checklist-report,vehicle-log-history/v2}`, `GET/POST/PUT/DELETE trip(/:id)`, `GET trip/v2`, `GET trip/completed-trip`, `POST trip/status/:id`, `GET trip/{coords,trip-route}/:id`, `GET trip/shipment-track`, `GET/PUT trip/vehicle-change-request(/:id)`, `PUT trip/{vehicle-shift,vehicle-change}/:id`, `POST vehicle/coords`, `GET/POST/PUT/DELETE vehicle/virtual-checkpoint(/:id)`, `GET device/{drivers,vehicle-owner,auto-complete,place}`, `POST device/{location,reverse-geocode}`, `GET public/administrative-divisions`, plus direct `GET https://osm.lodbod.com/reverse` in 3 components.
- **Payments, Subscriptions, Points, Media & Notifications:** `POST payment/{v2,v3,point}`, `GET payment/{point/:userId,point-transaction,refundable-point,proforma-invoice/:id,payment-log,commission-report,payment-partners}`, `GET/POST payment/point-refund-request(/:id)`, `POST payment/refund-request`, `GET payment/creditor/validation`, `GET/PUT payment/{tax-rate,payment-partner/status/:id,payment-partner/:id}`, `GET subscription/{subscription-plans,plan-features,vehicle-trend/:id,schedule-plan-update/:id,applicable-policy/:id}`, `GET/PUT subscription/{plan/:id,plan-price(/:id),refund-request(/:id),subscription-policy(/:id),expiry-reminder(/:id)}`, `PUT subscription/{plan-feature/:id,temporary-upgrade/v2/:id,cancel-subscription/:id,payment-status}`, `POST subscription/{grace-period/:id,payment/v2}`, `POST /media/upload(/v2)`, `POST /notification/send`, `GET notification/v2`, `PUT notification/{seen/:id,seen/all}`, `GET/POST /vehicle/document-expiry-day`, `GET /notification/tags`, `POST /notification/message`.

### 5.3 WebSocket (`socket.io-client`) Audit
- Opens independent Socket.IO connections (`path: "/socket.io"`, `transports: ["websocket"]`, **unauthenticated handshake**) in **5 separate components**:
  1. `LiveTracking/index.tsx` -> `device_event`
  2. `ShipmentTracking.tsx` -> `device_event` + triggers `getLiveShipmentTrackThunk` on `locationReach`
  3. `AcceptedOrder.tsx` -> `payment_status_update-${validationTraceId}`
  4. `Vehicles/list/index.tsx` -> `payment_status_update-${validationTraceId}`
  5. `PointPurchaseModal.tsx` -> `payment_status_update-${validationTraceId}`

### 5.4 Call Counts, Waterfalls & Missing Caching
- **Dashboard Mount Call Explosion (20–60 HTTP requests per mount):**
  - Vehicle Owner dashboard mount fires `GET auth/profile` **4 times** (`RootNavigator`, `MainLayout`, `Footer`, `UsernamePoints`), `POST /notification/send`, `GET notification/v2`, `GET dashboard/vehicle-owner`, `GET content`, `GET /vehicle?status=pending`, `GET /vehicle/vehicle-locations`, `GET /trip/v2?onGoingTrip=true`, plus an **N+1 waterfall** of up to 20 `POST device/reverse-geocode` calls — and because `isTokenExpired()` always returns `true`, every single request triggers a preceding `GET auth/refresh`!
  - Shipper dashboard mount fires `GET dashboard/shipper` twice (`DashboardHeader` and `ShipperMainDashboard`).
  - Platform Admin dashboard mount fires 6 unaggregated endpoints simultaneously on the client.
- **Missing Reference Caching:** `public/administrative-divisions`, `vehicle/units`, `vehicle/vehicle-types`, `vehicle/vehicle-categories`, `vehicle/plate-colors`, `vehicle/policy-types`, `vehicle/insurance-company`, and `vehicle/sthaniya` are re-fetched on every form mount without HTTP or server-side cache headers.

---

## 6. SSR/RSC Boundary & Third-Party Lock-In Summary

- **SSR vs Client Boundaries:** Static legal/support pages (`/privacy-policy`) and shell layouts belong in React Server Components; `AppShell` hydrates `/api/bff/bootstrap` server-side inside `<Suspense>`; heavy browser-only modules (`Leaflet`, `Chart.js`, `react-quill-new`, `xlsx`) must load lazily (`ssr: false` or dynamic import) in Client Components.
- **Third-Party Coupling:**
  - **Firebase Cloud Messaging:** `firebase@^10.12.1` + `public/firebase-messaging-sw.js` loading `firebasejs/8.10.1` from external CDN.
  - **Direct `osm.lodbod.com` calls & `via.placeholder.com`:** Bypassed API proxy and introduced external availability failures.
  - **Payment Gateways:** ConnectIPS hidden DOM `<form>` auto-submit and NepalPay QR + Socket.IO listeners duplicated across 3 components.
  - **TQMS & Pipelines:** Hardcoded `https://tqms.bitspanda.com` origin check in `ProfileInformation.tsx` and `CI=false` in `bitbucket-pipelines.yml` suppressing build warnings.
