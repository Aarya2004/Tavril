# Privacy Policy — Tavril

**Effective Date:** April 18, 2026
**Last Updated:** April 18, 2026
**Version:** 1.0

---

## 1. Introduction and Data Controller

MedPort Inc. ("MedPort," "we," "us," or "our") operates the Tavril mobile application ("Application" or "Tavril"). MedPort Inc. is the data controller responsible for your personal information as described in this Privacy Policy.

**Data Controller Contact:**
MedPort Inc.
[TBD: Arav to fill — registered business address]
Email: medportgeneral@gmail.com

**Data Protection Officer (DPO):** [TBD: Arav to fill — DPO name or "None appointed" if exempt as small organization]

This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use Tavril. Please read this policy carefully. If you disagree with the terms herein, please discontinue use of the Application.

---

## 2. Core Privacy Principle: On-Device Processing

Tavril is architected as a privacy-first application. The foundational design principle is that **your health and medication data is processed locally on your device** using the Cactus on-device inference engine. Under normal operation:

- Medication lists, pharmacokinetic simulations, and drug interaction analyses are computed entirely on your device.
- HealthKit data read by Tavril never leaves your device.
- No health data is transmitted to MedPort servers as part of the standard application flow.

The limited exceptions to this principle are described in Section 5 (PPCR Cloud Routing — Optional) and Section 6 (Telemetry and Analytics).

---

## 3. Information We Collect

### 3.1 Information You Provide Directly

**Medication and Supplement Information:** You may verbally or manually enter medications, supplements, and related dosage information. This data is stored exclusively in encrypted local storage on your device (SQLite database encrypted via iOS Data Protection). It is never transmitted to our servers as part of standard application operation.

**Voice Input:** When you use the voice interface, audio is captured for the duration of your session, transcribed on-device using the Cactus speech-to-text model (Parakeet), and then immediately discarded. Raw audio is not persisted beyond the active session.

### 3.2 Information from Apple HealthKit

With your explicit permission, Tavril reads the following data categories from Apple HealthKit. This data is accessed read-only, processed on-device, and is **never transmitted off your device**:

| Data Type                                                             | Purpose                                       | Cloud Transmission |
| --------------------------------------------------------------------- | --------------------------------------------- | ------------------ |
| Medications (HKClinicalRecord)                                        | Medication list seeding, interaction checking | Never              |
| Blood Glucose (HKQuantityTypeIdentifierBloodGlucose)                  | CGM-aware PK simulation                       | Never              |
| Heart Rate (HKQuantityTypeIdentifierHeartRate)                        | Physiological context for PK modeling         | Never              |
| Heart Rate Variability (HKQuantityTypeIdentifierHeartRateVariability) | Stress/autonomic context                      | Never              |
| Respiratory Rate (HKQuantityTypeIdentifierRespiratoryRate)            | Vitals context                                | Never              |
| Oxygen Saturation (HKQuantityTypeIdentifierOxygenSaturation)          | Vitals context                                | Never              |
| Body Mass (HKQuantityTypeIdentifierBodyMass)                          | Weight-based dosing simulation                | Never              |

We do not write any data to Apple HealthKit.

### 3.3 Automatically Collected Technical Information

When you use Tavril, certain technical information is automatically collected:

**Crash Reports and Diagnostics:** If the Application crashes, an anonymized crash report may be collected. These reports contain device type, operating system version, application version, and a stack trace. Crash reports do **not** contain your health data, medication information, voice recordings, or HealthKit data. Crash reporting is enabled by default but may be disabled in Application Settings.

**Aggregate Usage Telemetry (Opt-In):** With your explicit consent during onboarding, we may collect anonymized, aggregate usage statistics such as feature engagement frequency and session duration. This data is stripped of any identifiers before transmission. No health data is included. You may withdraw this consent at any time in Settings > Privacy.

### 3.4 Information We Do Not Collect

We explicitly do **not** collect:

- Your name, email address, or any account credentials (the Application has no account/login system).
- Your precise or coarse location.
- Contacts, calendar, or other device data beyond HealthKit (if granted).
- Advertising identifiers (IDFA).
- Any biometric data beyond what you explicitly provide.

---

## 4. How We Use Information

| Data                               | Purpose                                                       | Legal Basis (GDPR)                                                   |
| ---------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------- |
| Medication data (on-device)        | Core pharmacokinetic simulation and drug interaction analysis | Legitimate interest; explicit consent for health data (Art. 9(2)(a)) |
| HealthKit data (on-device)         | Enhance simulation accuracy with physiological context        | Explicit consent (Art. 9(2)(a))                                      |
| Voice audio (ephemeral, on-device) | Transcription for voice interface                             | Legitimate interest; explicit consent                                |
| Crash reports                      | Application stability and bug fixing                          | Legitimate interest (Art. 6(1)(f))                                   |
| Aggregate usage telemetry (opt-in) | Product improvement and feature prioritization                | Consent (Art. 6(1)(a))                                               |

We do not use your data for advertising, profiling, or any purpose beyond those stated above.

---

## 5. PPCR Cloud Routing — Optional Feature

### 5.1 What Is PPCR?

The Privacy-Preserving Cloud Routing ("PPCR") feature is an **opt-in** capability that routes certain queries to cloud-based inference when the on-device model's confidence score falls below a configurable threshold (default: 0.7). This is designed to improve response quality for complex, rare, or edge-case pharmacokinetic questions.

### 5.2 Your Consent

PPCR is **disabled by default**. You must explicitly enable it in Settings > AI Processing > Cloud Routing. A clear disclosure is presented before activation, and you may disable it at any time.

### 5.3 What Is Sent

When PPCR is active and triggered:

- Only the **query text** (the anonymized question or context fragment that triggered the cloud handoff) is transmitted.
- Your name, device identifiers, medication history, and HealthKit data are **not** included in cloud-routed queries.
- Queries are transmitted over HTTPS/TLS 1.3 using certificate pinning.

### 5.4 Third-Party Cloud Processing

PPCR queries may be processed by Google (Gemini API). Google's processing is governed by their [API Services Terms of Service](https://developers.google.com/terms) and [Privacy Policy](https://policies.google.com/privacy). MedPort has entered into appropriate data processing agreements with Google as a sub-processor.

[LEGAL REVIEW NEEDED: Confirm Google Gemini API DPA terms are sufficient and whether a formal DPA needs to be executed for EU/EEA users.]

---

## 6. Cookies and Analytics

Tavril is a native iOS application and does not use web cookies. We do not embed web tracking pixels, third-party advertising SDKs, or social media tracking infrastructure.

If you access our support website (medportgeneral@gmail.com — [TBD: Arav to fill — support website URL if any]), standard web analytics may apply. A separate cookie notice will be presented on any web properties.

---

## 7. Third-Party Services

| Service                 | Purpose                                        | Data Shared                                                                           | Privacy Policy                                               |
| ----------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Apple (iOS/HealthKit)   | Device operating system, HealthKit integration | Device crash telemetry only (through Apple's standard crash reporting infrastructure) | [Apple Privacy Policy](https://www.apple.com/legal/privacy/) |
| Cactus (cactus-compute) | On-device AI inference engine (LLM + STT)      | No data transmitted — runs fully locally                                              | [TBD: Arav to fill — Cactus privacy policy URL]              |
| Google (Gemini API)     | Optional cloud inference (PPCR, opt-in only)   | Anonymized query text only, when PPCR is enabled                                      | [Google Privacy Policy](https://policies.google.com/privacy) |

Tavril does not integrate third-party advertising networks, social login providers, or data brokers.

---

## 8. Data Retention

| Data Category                | Retention Period                                                            | Location                               |
| ---------------------------- | --------------------------------------------------------------------------- | -------------------------------------- |
| Medication and health data   | Until you delete it within the app or uninstall the app                     | On-device only                         |
| Voice audio                  | Session duration only; not persisted                                        | On-device only                         |
| HealthKit data (read)        | Not stored by Tavril; accessed in-memory per session                      | On-device only                         |
| Crash reports                | 90 days from collection                                                     | MedPort crash reporting infrastructure |
| Aggregate telemetry (opt-in) | Aggregated; retained indefinitely in anonymized form                        | MedPort analytics infrastructure       |
| PPCR query text              | Not retained by MedPort; subject to Google's retention policy for API calls | Google infrastructure                  |

You may delete all locally stored data by using Settings > Privacy > Delete All Data, or by uninstalling the Application.

---

## 9. Security

We implement appropriate technical and organizational measures to protect your information:

- **On-device encryption:** All data stored by Tavril uses iOS Data Protection (AES-256). Data is encrypted at rest and inaccessible when the device is locked.
- **Secure Enclave:** Where applicable, cryptographic operations leverage the iOS Secure Enclave.
- **Network security:** All network communications use HTTPS with TLS 1.3 and certificate pinning. HTTP connections are blocked via App Transport Security (ATS).
- **No cloud storage of health data:** The primary security measure is not storing sensitive health data in the cloud in the first place.
- **Minimal permissions:** Tavril requests only the specific HealthKit data types required for its functionality.

No system is perfectly secure. In the event of a data breach involving your personal information, we will notify affected users as required by applicable law.

---

## 10. Children's Privacy (COPPA)

Tavril is rated 17+ and is not directed to children under the age of 13. We do not knowingly collect personal information from children under 13. If we learn that we have inadvertently collected such information, we will delete it promptly. The Application's age rating and App Store restrictions are configured to prevent installation by minors under 17.

If you are a parent or guardian and believe your child has provided personal information to us, please contact us at medportgeneral@gmail.com.

---

## 11. Your Rights and Choices

### 11.1 All Users

- **Access:** You may view all medication data stored by Tavril within the Application itself.
- **Deletion:** You may delete individual medication entries or all stored data via Settings > Privacy > Delete All Data.
- **Opt-out of telemetry:** Disable aggregate usage telemetry at any time in Settings > Privacy > Usage Analytics.
- **Revoke HealthKit access:** You may revoke HealthKit permissions at any time via iOS Settings > Privacy & Security > Health > Tavril.

### 11.2 Rights Under GDPR (EEA and UK Residents)

If you are located in the European Economic Area (EEA) or United Kingdom, you have the following rights under the General Data Protection Regulation (GDPR) and UK GDPR:

- **Right of Access (Art. 15 GDPR):** Request a copy of the personal data we hold about you.
- **Right to Rectification (Art. 16 GDPR):** Request correction of inaccurate personal data.
- **Right to Erasure (Art. 17 GDPR):** Request deletion of your personal data ("right to be forgotten"), subject to legal retention requirements.
- **Right to Restriction of Processing (Art. 18 GDPR):** Request that we restrict processing of your personal data.
- **Right to Data Portability (Art. 20 GDPR):** Receive your personal data in a structured, commonly used, machine-readable format.
- **Right to Object (Art. 21 GDPR):** Object to processing of your personal data based on legitimate interests.
- **Rights related to automated decision-making (Art. 22 GDPR):** Tavril does not make automated decisions with legal or similarly significant effects.
- **Right to lodge a complaint:** You have the right to lodge a complaint with your local supervisory authority. In the EU, contact your national Data Protection Authority. In the UK, contact the Information Commissioner's Office (ICO) at [ico.org.uk](https://ico.org.uk).

**Legal Basis for Processing (GDPR Art. 13/14 Disclosure):**

- Health data processed on-device: Legal basis is explicit consent (GDPR Art. 6(1)(a) and Art. 9(2)(a)). You provide consent when you grant HealthKit permissions and when you enable PPCR.
- Crash reports: Legal basis is legitimate interest (GDPR Art. 6(1)(f)) — specifically, our interest in maintaining a stable and secure application.
- Aggregate telemetry: Legal basis is consent (GDPR Art. 6(1)(a)).

Because Tavril's primary processing occurs entirely on-device, the volume of personal data transmitted to or held by MedPort servers is minimal by design.

**International Transfers (EEA/UK):** To the extent any personal data (e.g., crash reports, opt-in telemetry) is transferred to the United States, such transfers are made pursuant to Standard Contractual Clauses (SCCs) as adopted by the European Commission, or other appropriate safeguards as permitted under GDPR Chapter V. [LEGAL REVIEW NEEDED: Confirm SCCs are in place with sub-processors.]

### 11.3 Rights Under CCPA/CPRA (California Residents)

**Notice of Collection:** This section serves as Tavril's "Notice at Collection" for purposes of the California Consumer Privacy Act (Cal. Civ. Code §§ 1798.100 et seq., "CCPA") as amended by the California Privacy Rights Act ("CPRA").

**Categories of Personal Information Collected:**

| Category (CCPA Category)                          | Collected?                       | Purpose            |
| ------------------------------------------------- | -------------------------------- | ------------------ |
| Identifiers (name, email, device ID)              | No                               | N/A                |
| Personal information (Cal. Civ. Code §1798.80(e)) | No — health data stays on-device | N/A                |
| Protected classification characteristics          | No                               | N/A                |
| Commercial information                            | No                               | N/A                |
| Biometric information                             | No                               | N/A                |
| Internet/network activity                         | Crash reports only               | App stability      |
| Geolocation data                                  | No                               | N/A                |
| Sensory data (audio)                              | On-device only; not retained     | Voice interface    |
| Health and medical information                    | On-device only; not transmitted  | Core functionality |

**Sale of Personal Information:** MedPort does not sell your personal information. MedPort does not share your personal information for cross-context behavioral advertising.

**Your CCPA/CPRA Rights:**

- Right to Know (§ 1798.110): Request disclosure of the categories and specific pieces of personal information collected.
- Right to Delete (§ 1798.105): Request deletion of your personal information.
- Right to Correct (§ 1798.106): Request correction of inaccurate personal information.
- Right to Opt-Out: As we do not sell personal information, no opt-out mechanism is required. We do not engage in cross-context behavioral advertising.
- Right to Non-Discrimination (§ 1798.125): We will not discriminate against you for exercising your CCPA rights.
- Right to Limit Use of Sensitive Personal Information (§ 1798.121): Health information processed by Tavril is not sent to our servers. To the extent it is sensitive personal information under CPRA, we limit its use to the core purpose of providing the Application.

To exercise any of the above rights, submit a request to: medportgeneral@gmail.com. We will respond within 45 days as required by CCPA § 1798.130(a)(2).

---

## 12. Data Breach Notification

In the event of a data breach that is likely to result in a risk to the rights and freedoms of individuals, we will:

- Notify affected users without undue delay and within 72 hours of becoming aware, where feasible (GDPR Art. 33/34).
- Notify the applicable supervisory authority as required.
- Provide clear information about the nature of the breach, categories and approximate number of data subjects affected, likely consequences, and measures taken or proposed.

---

## 13. Changes to This Privacy Policy

We may update this Privacy Policy from time to time. Material changes will be communicated through:

- An in-app notification presented upon the next launch of Tavril.
- An updated "Last Updated" date at the top of this document.

Continued use of Tavril after a policy update constitutes your acceptance of the revised terms, to the extent permitted by applicable law. For material changes involving how we process sensitive health data, we will seek fresh consent where required.

---

## 14. Contact Us

For any privacy-related questions, rights requests, or concerns:

**MedPort Inc.**
Email: medportgeneral@gmail.com
[TBD: Arav to fill — physical mailing address upon incorporation]

For EEA/UK users exercising GDPR rights, you may also contact: medportgeneral@gmail.com with subject line "GDPR Rights Request."

Response time: We aim to respond within 30 days. CCPA requests will receive a response within 45 days.

---

_This Privacy Policy was prepared for MedPort Inc. in connection with the Tavril application. [LEGAL REVIEW NEEDED: This document should be reviewed by qualified legal counsel before publication, particularly regarding GDPR sub-processor agreements, CCPA verification procedures, and any jurisdiction-specific requirements applicable to health-related applications.]_
