import React from "react";
import { color } from "@/core/theme/tokens";

export function PrivacyPolicyView() {
  return (
    <div
      style={{
        maxWidth: 960,
        margin: "0 auto",
        padding: "24px 20px",
        backgroundColor: color.WHITE,
        borderRadius: 12,
        textAlign: "justify",
        color: color.TEXT_COLOR,
      }}
    >
      <h1 style={{ fontSize: 28, fontWeight: 700, marginBottom: 16 }}>
        PRIVACY POLICY
      </h1>
      <p style={{ lineHeight: 1.6, marginBottom: 12 }}>
        Load Board Private Limited (&ldquo;Lodbod&rdquo;, &ldquo;we,&rdquo; &ldquo;us,&rdquo; or
        &ldquo;our&rdquo;) is committed to protecting the privacy of users of our Lodbod
        Application (&ldquo;App&rdquo;). This Privacy Policy outlines how we collect, use, and
        disclose data from users of the App.
      </p>
      <p style={{ lineHeight: 1.6, marginBottom: 20 }}>
        By using our App, you agree to the terms of this Privacy Policy. If you do not agree
        with the terms of this Privacy Policy, please uninstall the App.
      </p>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>
        1. Types of Data Collected
      </h2>
      <p style={{ fontWeight: 600, marginBottom: 6 }}>1.1 Personal Data</p>
      <p style={{ lineHeight: 1.6 }}>
        When using our Service, we may ask you to provide us with certain Personally
        Identifiable Information that may be used to contact or identify you, including:
      </p>
      <ul style={{ lineHeight: 1.9, paddingLeft: 24, marginBottom: 16 }}>
        <li>E-mail address</li>
        <li>Name and surname</li>
        <li>Landline and mobile phone number</li>
        <li>IP address and location data</li>
        <li>Financial transaction and banking details</li>
        <li>Customers, Order, Vehicle, and Insurance details</li>
        <li>Government issued documents and Company details</li>
      </ul>

      <p style={{ fontWeight: 600, marginBottom: 6 }}>1.2 Usage and Device Data</p>
      <p style={{ lineHeight: 1.6, marginBottom: 12 }}>
        Usage Data may be collected automatically when you use the Service, including IP
        address, browser type, visited pages, visit timestamps, unique device identifiers, and
        diagnostic data.
      </p>

      <p style={{ fontWeight: 600, marginBottom: 6 }}>1.3 Location Data</p>
      <p style={{ lineHeight: 1.6, marginBottom: 12 }}>
        We collect accurate or approximate location data from Carriers and Consignors to
        facilitate load dispatch, live tracking, safety monitoring, and fraud prevention.
      </p>

      <p style={{ fontWeight: 600, marginBottom: 6 }}>1.4 Financial Transaction Data</p>
      <p style={{ lineHeight: 1.6, marginBottom: 16 }}>
        We collect financial transaction data associated with the Service, including order
        details, transport data, distance travelled, transaction amounts, and payment partners.
      </p>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>2. Use of Data</h2>
      <ul style={{ lineHeight: 1.9, paddingLeft: 24, marginBottom: 16 }}>
        <li>To match loads with carriers and facilitate communication between parties.</li>
        <li>To manage and administer your account, authentication, security, and support.</li>
        <li>To monitor platform usage and detect, prevent, and address technical issues.</li>
      </ul>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>
        3. Sharing Your Information
      </h2>
      <p style={{ lineHeight: 1.6, marginBottom: 16 }}>
        We take all steps reasonably necessary to ensure your data is treated securely and
        never transferred without adequate data-protection controls.
      </p>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>
        4. Password Protection &amp; OTP
      </h2>
      <p style={{ lineHeight: 1.6, marginBottom: 16 }}>
        You are responsible for maintaining the confidentiality of your password. We may use
        One Time Password (OTP) verification for sensitive actions. Contact{" "}
        <a href="mailto:support@lodbod.com" style={{ color: color.PRIMARY }}>
          support@lodbod.com
        </a>{" "}
        if you suspect unauthorized access.
      </p>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>
        5. Data Retention and Deletion
      </h2>
      <p style={{ lineHeight: 1.6, marginBottom: 16 }}>
        Users may request account deletion via{" "}
        <strong>support@lodbod.com</strong> or <strong>+977 9766388646</strong>. Requests are
        reviewed by our Fleet Manager to ensure no ongoing trips, active bids, or assigned
        resources remain open before permanent deactivation.
      </p>

      <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}>6. Contact Us</h2>
      <p style={{ lineHeight: 1.6 }}>
        Questions or concerns? Reach us at{" "}
        <a href="mailto:support@lodbod.com" style={{ color: color.PRIMARY }}>
          support@lodbod.com
        </a>{" "}
        or Bhanimandal-03, Lalitpur, Nepal.
      </p>
    </div>
  );
}

export default PrivacyPolicyView;
