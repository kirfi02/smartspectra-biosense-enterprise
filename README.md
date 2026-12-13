# SmartSpectra BioSense Enterprise

> Enterprise-grade rPPG human-sensing platform powered by the **Presage SmartSpectra SDK**, **TensorFlow.js**, and **Google Firebase**.

[![React](https://img.shields.io/badge/React-19-blue.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Ready-blue.svg)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-cyan.svg)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore%20%26%20Auth-orange.svg)](https://firebase.google.com/)
[![License](https://img.shields.io/badge/License-Apache%202.0-green.svg)](LICENSE)

---

## 🚀 Overview

**SmartSpectra BioSense Enterprise** is a production-grade, zero-trust web application that captures real-time human biometric signals (**Heart Rate, HRV, Respiration Rate, Stress Index, Posture**) through a standard webcam using advanced **CHROM/POS Remote Photoplethysmography (rPPG)** and machine learning facial landmark detection.

---

## ✨ Core Features

* **ML Face Mesh Tracking**: Powered by TensorFlow.js and MediaPipe Face Mesh for precise auto-detected facial ROI isolation (forehead and cheeks).
* **Advanced CHROM rPPG Pipeline**: Real-time green-channel AC/DC blood volume pulse (BVP) extraction with adaptive peak-to-peak IBI heart rate calculations.
* **Enterprise Cloud & Analytics**: Firebase Auth, Firestore clinical audit logging, multi-department team wellness overviews, and one-click PDF executive reports (`jsPDF`).
* **Wearable BLE Calibration**: Web Bluetooth API support for pairing Bluetooth chest straps (e.g., Polar H10) for ground-truth biometric calibration.
* **Zero-Trust Privacy**: 100% client-side optical processing with zero video recording or cloud transmission (HIPAA & GDPR compliant).
* **Interactive Bio-Feedback Suites**: Includes *BioPulse Quest* (bio-gaming), *Zenith Wellbeing* (AI-powered Gemini breath coaching), *Focus Flow State* (posture & ergonomic guard), and *Admin Console* (seat licenses & webhook alerts).

---

## 🛠️ Tech Stack

* **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide React, Motion.
* **AI & Vision**: `@google/genai`, TensorFlow.js (`@tensorflow/tfjs`), MediaPipe Face Mesh (`@tensorflow-models/face-landmarks-detection`).
* **Backend & Cloud**: Node.js, Express, Firebase Firestore & Authentication.
* **Reporting**: jsPDF (Automated executive wellness audit reports).

---

## 🏁 Getting Started

### Prerequisites
* Node.js (v18+)
* npm or bun

### Installation & Development

1. **Clone the repository**:
   ```bash
   git clone https://github.com/kirfi02/smartspectra-biosense-enterprise.git
   cd smartspectra-biosense-enterprise
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   Copy `.env.example` to `.env` and configure your API keys:
   ```bash
   cp .env.example .env
   ```

4. **Run the development server**:
   ```bash
   npm run dev
   ```

5. **Build for Production**:
   ```bash
   npm run build
   ```

---

## 🔒 Privacy & Compliance

SmartSpectra BioSense operates under a strict **Zero-Trust Privacy Guarantee**. All video frames are processed locally in volatile browser memory on an HTML5 canvas and immediately discarded. No video data is ever stored or transmitted to external servers.

---

## 📄 License

Distributed under the Apache 2.0 License. See `LICENSE` for more information.
