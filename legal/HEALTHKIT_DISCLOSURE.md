# HealthKit Data Usage Disclosure — Tavril

**Version:** 1.0
**Effective Date:** April 18, 2026
**Bundle ID:** com.medporthealth.tavril

This document serves as Tavril's required Apple HealthKit data usage disclosure, fulfilling the requirements of the Apple App Store Review Guidelines §5.1.2 and the Apple HealthKit Framework terms.

---

## Core Statement

Tavril reads select Apple HealthKit data types to enhance the accuracy of on-device pharmacokinetic simulations. **All HealthKit data is processed exclusively on your device. No HealthKit data is ever transmitted to MedPort servers, third-party analytics services, or any external destination.**

Tavril does **not** write data to Apple HealthKit.

---

## Data Types Read from HealthKit

### 1. Medications (Clinical Records)

| Field                   | Detail                                                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HealthKit Data Type** | `HKClinicalRecord` (type: `HKClinicalTypeIdentifierMedicationRecord`)                                                                                                                                                                                 |
| **FHIR Resource**       | `MedicationRequest`, `MedicationStatement`                                                                                                                                                                                                            |
| **Purpose**             | Automatically populate the user's medication list from HealthKit Clinical Records (e.g., sourced from a connected health system or EHR). Reduces manual data entry and improves completeness of the medication profile used for interaction checking. |
| **Retention**           | Not stored by Tavril beyond the active session unless the user explicitly saves the medication to the local on-device database. On-device data is encrypted with iOS Data Protection (AES-256).                                                     |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                                                                |
| **User Control**        | Users may revoke HealthKit Clinical Records access at any time via iOS Settings > Privacy & Security > Health > Tavril > Clinical Records. Users may also delete individual medications saved to Tavril from within the Application.              |

### 2. Blood Glucose

| Field                   | Detail                                                                                                                                                                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.bloodGlucose`                                                                                                                                                                                                                                              |
| **Unit**                | mg/dL or mmol/L (converted to mg/dL internally)                                                                                                                                                                                                                                      |
| **Purpose**             | Enable glucose-aware pharmacokinetic modeling for users with diabetes. Blood glucose levels affect the distribution and metabolism of several drug classes (e.g., insulin, sulfonylureas, metformin). Tavril reads the most recent glucose values to contextualize PK simulations. |
| **Retention**           | Accessed in-memory during active session only. Not persisted to the on-device database.                                                                                                                                                                                              |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                                                                                               |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Blood Glucose.                                                                                                                                                                                                 |

### 3. Heart Rate

| Field                   | Detail                                                                                                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.heartRate`                                                                                                                                                                                                                       |
| **Unit**                | Beats per minute (BPM)                                                                                                                                                                                                                                     |
| **Purpose**             | Heart rate serves as a proxy for cardiac output, which influences the distribution phase of pharmacokinetics (particularly for high-extraction-ratio drugs and drugs with narrow therapeutic indices such as digoxin, beta-blockers, and antiarrhythmics). |
| **Retention**           | Accessed in-memory during active session only. Not persisted.                                                                                                                                                                                              |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                                                                     |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Heart Rate.                                                                                                                                                                          |

### 4. Heart Rate Variability (HRV)

| Field                   | Detail                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.heartRateVariabilitySDNN`                                                                                                                                                                                               |
| **Unit**                | Milliseconds (ms), SDNN                                                                                                                                                                                                                           |
| **Purpose**             | HRV is a marker of autonomic nervous system function. Autonomic tone affects gastric motility and gut perfusion, which influence oral drug absorption. HRV context improves simulation accuracy for drugs with significant first-pass metabolism. |
| **Retention**           | Accessed in-memory during active session only. Not persisted.                                                                                                                                                                                     |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                                                            |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Heart Rate Variability.                                                                                                                                                     |

### 5. Respiratory Rate

| Field                   | Detail                                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.respiratoryRate`                                                                                                                                     |
| **Unit**                | Breaths per minute                                                                                                                                                             |
| **Purpose**             | Respiratory rate is used as a component of physiological state assessment, relevant to drugs affecting respiratory function (e.g., opioids, benzodiazepines, bronchodilators). |
| **Retention**           | Accessed in-memory during active session only. Not persisted.                                                                                                                  |
| **Cloud Transmission**  | Never.                                                                                                                                                                         |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Respiratory Rate.                                                                                        |

### 6. Oxygen Saturation (SpO2)

| Field                   | Detail                                                                                                                                                                                                    |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.oxygenSaturation`                                                                                                                                                               |
| **Unit**                | Percentage (%)                                                                                                                                                                                            |
| **Purpose**             | Blood oxygen saturation is relevant for assessing the context for drugs with pulmonary effects and for tracking the potential respiratory side effects of medications such as opioids or benzodiazepines. |
| **Retention**           | Accessed in-memory during active session only. Not persisted.                                                                                                                                             |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                    |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Oxygen Saturation.                                                                                                                  |

### 7. Body Mass (Weight)

| Field                   | Detail                                                                                                                                                                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HealthKit Data Type** | `HKQuantityTypeIdentifier.bodyMass`                                                                                                                                                                                                                                                                   |
| **Unit**                | Kilograms (converted to kg internally)                                                                                                                                                                                                                                                                |
| **Purpose**             | Body weight is a critical parameter in pharmacokinetic modeling. Volume of distribution, loading doses, and maintenance doses for many medications (e.g., aminoglycosides, chemotherapy, heparin) are calculated on a mg/kg or mg/m² basis. Weight-based PK simulation improves educational accuracy. |
| **Retention**           | May be saved to the on-device encrypted database as part of the user's health profile, if the user explicitly confirms.                                                                                                                                                                               |
| **Cloud Transmission**  | Never.                                                                                                                                                                                                                                                                                                |
| **User Control**        | Revocable via iOS Settings > Privacy & Security > Health > Tavril > Body Measurements. Users may delete saved weight data from within the Application.                                                                                                                                              |

---

## Summary Table

| Data Type                      | Read | Write | Persisted On-Device | Transmitted to Cloud |
| ------------------------------ | ---- | ----- | ------------------- | -------------------- |
| Medications (Clinical Records) | Yes  | No    | Only if user saves  | Never                |
| Blood Glucose                  | Yes  | No    | No                  | Never                |
| Heart Rate                     | Yes  | No    | No                  | Never                |
| Heart Rate Variability         | Yes  | No    | No                  | Never                |
| Respiratory Rate               | Yes  | No    | No                  | Never                |
| Oxygen Saturation              | Yes  | No    | No                  | Never                |
| Body Mass                      | Yes  | No    | Only if user saves  | Never                |

---

## Permission Request Timing and Context

Tavril requests HealthKit permissions only when the user navigates to a feature that requires them, not at app launch. Each permission request is accompanied by an in-app explanation of why the data is needed, displayed before the iOS system permission dialog is shown.

---

## Data Sharing

HealthKit data accessed by Tavril is **not shared with any third party**, including:

- MedPort Inc. servers.
- Advertising networks.
- Analytics providers.
- Research organizations.
- Other applications.

The only exception is the optional PPCR cloud routing feature, which does **not** include HealthKit data in any cloud-routed query. See the Tavril Privacy Policy for details.

---

## Compliance Statement

Tavril's use of HealthKit complies with:

- Apple HealthKit Framework Terms: Data is used only to provide health and fitness services requested by the user. Data is not used for advertising, sold to data brokers, or used for purposes unrelated to improving the user's health and fitness.
- Apple App Store Review Guidelines §5.1.2: Apps using HealthKit must have a privacy policy and may not use or disclose to third parties data gathered in the health, fitness, and medical domains for purposes other than improving health, medical, and fitness management.
- HIPAA Safe Harbor: HealthKit data is processed entirely on-device. No Protected Health Information (PHI) is transmitted to or stored by MedPort. The Safe Harbor de-identification method under 45 CFR § 164.514(b) is applicable to the minimal anonymized telemetry MedPort may receive (which contains no HealthKit data).

---

## Info.plist Usage Description Strings

The following usage description strings are included in the application's `Info.plist` and are presented to the user when HealthKit permissions are requested:

```
NSHealthShareUsageDescription:
"Tavril reads your medications, vitals, and glucose data to run
on-device pharmacokinetic simulations. All data stays on your device
and is never uploaded. This helps Tavril give you more accurate
drug interaction insights."

NSHealthUpdateUsageDescription:
"Tavril does not write data to Apple Health."
```

Note: `NSHealthUpdateUsageDescription` is included as required by Apple, though Tavril does not write to HealthKit. The string accurately reflects this.

---

## Questions

For questions about Tavril's HealthKit data usage, contact:

MedPort Inc.
Email: medportgeneral@gmail.com
