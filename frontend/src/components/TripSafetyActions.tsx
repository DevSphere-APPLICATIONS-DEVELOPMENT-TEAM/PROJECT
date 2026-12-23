import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SAFETY_CONTACTS, type SafetyContact } from "../constants/safetyContacts";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_URL } from "../constants/api";

export interface TripSummaryInput {
  driverName?: string | null;
  vehicleModel?: string | null;
  vehicleColor?: string | null;
  plateNumber?: string | null;
  pickup?: string | null;
  destination?: string | null;
  departureDate?: string | null;
  departureTime?: string | null;
  costPerPerson?: number | string | null;
}

export interface TripSafetyActionsProps extends TripSummaryInput {
  rideId?: string;
  compact?: boolean;
  disabled?: boolean;
}

function normalizeField(value?: string | null): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "undefined" || lower === "null") return null;
  return trimmed;
}

function formatNumericCost(cost?: number | string | null): string | null {
  if (cost === null || cost === undefined) return null;
  if (typeof cost === "string" && cost.trim() === "") return null;
  const numeric = Number(cost);
  if (!Number.isFinite(numeric)) return null;
  return `RM ${numeric.toFixed(2)}`;
}

/**
 * Formats non-sensitive ride details into a plain-text summary suitable for
 * sharing with trusted contacts. Excludes matric numbers, personal contact
 * info, internal database IDs, and local development URLs.
 */
export function formatTripSummary(input: TripSummaryInput): string {
  const driver = normalizeField(input.driverName) ?? "Not provided";
  const model = normalizeField(input.vehicleModel);
  const color = normalizeField(input.vehicleColor);
  const plate = normalizeField(input.plateNumber) ?? "Not provided";
  const pickup = normalizeField(input.pickup) ?? "Not provided";
  const destination = normalizeField(input.destination) ?? "Not provided";
  const date = normalizeField(input.departureDate);
  const time = normalizeField(input.departureTime);
  const cost = formatNumericCost(input.costPerPerson);

  let vehicleText = "Not provided";
  if (model && color) {
    vehicleText = `${model} (${color})`;
  } else if (model) {
    vehicleText = model;
  } else if (color) {
    vehicleText = color;
  }

  let departureText = "Not provided";
  if (date && time) {
    departureText = `${date} at ${time}`;
  } else if (date) {
    departureText = date;
  } else if (time) {
    departureText = time;
  }

  const lines = [
    "CampusRide Trip Details",
    `Driver: ${driver}`,
    `Vehicle: ${vehicleText}`,
    `Plate Number: ${plate}`,
    `Pickup: ${pickup}`,
    `Destination: ${destination}`,
    `Departure: ${departureText}`,
  ];

  if (cost !== null) {
    lines.push(`Cost Per Person: ${cost}`);
  }

  return lines.join("\n");
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export default function TripSafetyActions({
  rideId,
  compact = false,
  driverName,
  vehicleModel,
  vehicleColor,
  plateNumber,
  pickup,
  destination,
  departureDate,
  departureTime,
  costPerPerson,
  disabled = false,
}: TripSafetyActionsProps) {
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [manualCopyVisible, setManualCopyVisible] = useState(false);
  const [safetyModalVisible, setSafetyModalVisible] = useState(false);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [contactCopyNote, setContactCopyNote] = useState<{
    id: string;
    message: string;
    isError?: boolean;
  } | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportFeedback, setReportFeedback] = useState("");
  const [reportLoading, setReportLoading] = useState(false);

  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const contactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
      if (contactTimerRef.current) clearTimeout(contactTimerRef.current);
    };
  }, []);

  const tripSummary = useMemo(
    () =>
      formatTripSummary({
        driverName,
        vehicleModel,
        vehicleColor,
        plateNumber,
        pickup,
        destination,
        departureDate,
        departureTime,
        costPerPerson,
      }),
    [
      driverName,
      vehicleModel,
      vehicleColor,
      plateNumber,
      pickup,
      destination,
      departureDate,
      departureTime,
      costPerPerson,
    ]
  );

  const submitSafetyReport = async () => {
    if (!rideId) {
      setReportFeedback("Ride details are unavailable for this report.");
      return;
    }
    try {
      setReportLoading(true);
      setReportFeedback("");
      const token = await AsyncStorage.getItem("token");
      const response = await fetch(`${API_URL}/rides/${rideId}/safety-report`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: reportText }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to submit safety report.");
      setReportText("");
      setReportFeedback("Safety report saved.");
    } catch (error) {
      setReportFeedback(error instanceof Error ? error.message : "Unable to submit safety report.");
    } finally {
      setReportLoading(false);
    }
  };

  const showShareFeedback = (message: string) => {
    if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    setShareFeedback(message);
    shareTimerRef.current = setTimeout(() => {
      setShareFeedback(null);
    }, 4000);
  };

  const handleOpenWhatsApp = async () => {
    if (disabled) return;
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(tripSummary)}`;
    try {
      await Linking.openURL(whatsappUrl);
    } catch {
      setManualCopyVisible(true);
    }
  };

  const handleShareTrip = async () => {
    if (disabled) return;
    setShareFeedback(null);

    if (Platform.OS !== "web") {
      try {
        await Share.share({ message: tripSummary });
      } catch {
        setManualCopyVisible(true);
      }
      return;
    }

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
    ) {
      try {
        await navigator.share({
          title: "CampusRide Trip Details",
          text: tripSummary,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
      }
    }

    const copied = await copyTextToClipboard(tripSummary);
    if (copied) {
      showShareFeedback(
        "Trip details copied! Paste it into WhatsApp or chat."
      );
      return;
    }

    setManualCopyVisible(true);
  };

  const handleCallContact = async (phone: string) => {
    const dialable = phone.replace(/[^\d+]/g, "");
    if (!dialable) return;
    try {
      await Linking.openURL(`tel:${dialable}`);
    } catch {
      setContactCopyNote({
        id: dialable,
        message: "Unable to open phone dialer on this device.",
        isError: true,
      });
    }
  };

  const handleEmailContact = async (email: string) => {
    try {
      await Linking.openURL(`mailto:${email}`);
    } catch {
      // Ignore if no mail client is configured
    }
  };

  const handleCopyNumber = async (contact: SafetyContact) => {
    if (contactTimerRef.current) clearTimeout(contactTimerRef.current);
    const copied = await copyTextToClipboard(contact.phone);
    if (copied) {
      setCopiedContactId(contact.id);
      setContactCopyNote({
        id: contact.id,
        message: `Copied ${contact.phone} to clipboard.`,
      });
    } else {
      setCopiedContactId(null);
      setContactCopyNote({
        id: contact.id,
        message: "Clipboard unavailable — please select the number manually.",
        isError: true,
      });
    }
    contactTimerRef.current = setTimeout(() => {
      setCopiedContactId(null);
      setContactCopyNote(null);
    }, 3000);
  };

  return (
    <View style={[styles.card, compact && styles.compactCard]}>
      {!compact && <Text style={styles.sectionTitle}>Trip Safety & Sharing</Text>}
      {!compact && <Text style={styles.helperSubtitle}>
        Share your ride summary with a trusted contact or access emergency
        hotlines anytime.
      </Text>}

      <View style={styles.buttonRow}>
        {!compact && <TouchableOpacity
          style={[styles.shareButton, disabled && styles.buttonDisabled]}
          onPress={handleShareTrip}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Share Trip"
        >
          <Text style={styles.shareButtonText}>↗ Share Trip</Text>
        </TouchableOpacity>}

        <TouchableOpacity
          style={[styles.safetyButton, disabled && styles.buttonDisabled]}
          onPress={() => setSafetyModalVisible(true)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Safety"
        >
          <Text style={styles.safetyButtonText}>🛡 Safety</Text>
        </TouchableOpacity>
      </View>

      {!compact && <TouchableOpacity
        style={[styles.whatsappRowButton, disabled && styles.buttonDisabled]}
        onPress={handleOpenWhatsApp}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Share via WhatsApp"
      >
        <Text style={styles.whatsappRowText}>Share via WhatsApp ›</Text>
      </TouchableOpacity>}

      {!compact && shareFeedback ? (
        <View style={styles.feedbackBanner}>
          <Text style={styles.feedbackText}>{shareFeedback}</Text>
        </View>
      ) : null}

      {/* Fallback Manual Copy Modal */}
      <Modal
        visible={manualCopyVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setManualCopyVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setManualCopyVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss copy trip details modal"
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Copy Trip Details</Text>
            <Text style={styles.modalDescription}>
              Automatic clipboard access is unavailable here. Select and copy
              the trip summary below to share it.
            </Text>

            <TextInput
              style={styles.summaryBox}
              value={tripSummary}
              multiline
              editable={false}
              selectTextOnFocus
              accessibilityLabel="Formatted trip summary"
            />

            <View style={styles.modalActionColumn}>
              <TouchableOpacity
                style={styles.whatsappModalButton}
                onPress={handleOpenWhatsApp}
                accessibilityRole="button"
                accessibilityLabel="Share trip summary via WhatsApp"
              >
                <Text style={styles.whatsappModalButtonText}>
                  Share via WhatsApp
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setManualCopyVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close copy trip details modal"
              >
                <Text style={styles.closeModalButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Safety & Emergency Contacts Modal */}
      <Modal
        visible={safetyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSafetyModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSafetyModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss safety contacts modal"
          />
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Safety & Emergency Contacts</Text>
              <TouchableOpacity
                onPress={() => setSafetyModalVisible(false)}
                style={styles.headerCloseIcon}
                accessibilityRole="button"
                accessibilityLabel="Close safety contacts"
              >
                <Text style={styles.headerCloseIconText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={styles.modalScroll}
              contentContainerStyle={styles.modalScrollContent}
            >
              <View style={styles.safetyTipBanner}>
                <Text style={styles.safetyTipTitle}>Boarding Safety Tip</Text>
                <Text style={styles.safetyTipText}>
                  Before getting into the car, always verify the{" "}
                  <Text style={styles.safetyTipBold}>plate number</Text> and{" "}
                  <Text style={styles.safetyTipBold}>vehicle model</Text> match
                  the ride details shown on your screen.
                </Text>
              </View>

              {SAFETY_CONTACTS.map((contact) => {
                const hasVerifiedPhone =
                  contact.verified && Boolean(contact.phone?.trim());
                const isCopied = copiedContactId === contact.id;
                const copyNote =
                  contactCopyNote?.id === contact.id ? contactCopyNote : null;

                return (
                  <View key={contact.id} style={styles.contactCard}>
                    <Text style={styles.contactLabel}>{contact.label}</Text>
                    <Text style={styles.contactSubtitle}>
                      {contact.subtitle}
                    </Text>

                    {hasVerifiedPhone ? (
                      <>
                        <Text selectable style={styles.contactPhone}>
                          {contact.phone}
                        </Text>

                        <View style={styles.contactActionRow}>
                          <TouchableOpacity
                            style={styles.callButton}
                            onPress={() => handleCallContact(contact.phone)}
                            accessibilityRole="button"
                            accessibilityLabel={`Call ${contact.label}`}
                          >
                            <Text style={styles.callButtonText}>Call</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.copyNumberButton}
                            onPress={() => handleCopyNumber(contact)}
                            accessibilityRole="button"
                            accessibilityLabel={`Copy number for ${contact.label}`}
                          >
                            <Text style={styles.copyNumberButtonText}>
                              {isCopied ? "Copied!" : "Copy Number"}
                            </Text>
                          </TouchableOpacity>
                        </View>

                        {copyNote ? (
                          <Text
                            style={[
                              styles.contactCopyStatus,
                              copyNote.isError && styles.contactCopyStatusError,
                            ]}
                          >
                            {copyNote.message}
                          </Text>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.pendingHotlineText}>
                        Hotline number pending verification
                      </Text>
                    )}

                    {contact.email ? (
                      <TouchableOpacity
                        style={styles.emailRow}
                        onPress={() => handleEmailContact(contact.email!)}
                        accessibilityRole="link"
                        accessibilityLabel={`Email ${contact.label}`}
                      >
                        <Text style={styles.emailLabel}>Email: </Text>
                        <Text style={styles.emailLink}>{contact.email}</Text>
                      </TouchableOpacity>
                    ) : null}

                    {contact.address ? (
                      <Text style={styles.contactAddress}>
                        {contact.address}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
              <View style={styles.reportCard}>
                <Text style={styles.safetyTipTitle}>Report a safety issue</Text>
                <TextInput value={reportText} onChangeText={setReportText} placeholder="Describe what happened" style={styles.reportInput} multiline maxLength={1000} />
                {!!reportFeedback && <Text style={styles.reportFeedback}>{reportFeedback}</Text>}
                <TouchableOpacity disabled={reportLoading || reportText.trim().length < 5} style={[styles.reportButton, (reportLoading || reportText.trim().length < 5) && styles.buttonDisabled]} onPress={submitSafetyReport}>
                  <Text style={styles.reportButtonText}>{reportLoading ? "Sending…" : "Submit Safety Report"}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={styles.closeModalButton}
              onPress={() => setSafetyModalVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Close safety and emergency contacts modal"
            >
              <Text style={styles.closeModalButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    padding: 18,
    borderRadius: 15,
    marginBottom: 17,
    borderWidth: 1,
    borderColor: "#DFD3C5",
  },
  compactCard: { padding: 0, marginTop: 14, borderWidth: 0, backgroundColor: "transparent" },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#333333",
    marginBottom: 6,
  },
  helperSubtitle: {
    fontSize: 12,
    color: "#7B7065",
    lineHeight: 17,
    marginBottom: 14,
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  shareButton: {
    flexGrow: 1,
    flexBasis: 132,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#F28A24",
    alignItems: "center",
    justifyContent: "center",
  },
  shareButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  safetyButton: {
    flexGrow: 1,
    flexBasis: 132,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#E5A3A3",
    alignItems: "center",
    justifyContent: "center",
  },
  safetyButtonText: {
    color: "#991B1B",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  whatsappRowButton: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#FFF9F2",
    borderWidth: 1,
    borderColor: "#F1E7DB",
    alignItems: "center",
  },
  whatsappRowText: {
    color: "#A65A25",
    fontSize: 12,
    fontWeight: "700",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  feedbackBanner: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "#ECFDF3",
    borderWidth: 1,
    borderColor: "#ABEFC6",
  },
  feedbackText: {
    color: "#15803D",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
    backgroundColor: "rgba(31, 24, 18, 0.45)",
  },
  modalBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "88%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#DFD3C5",
    padding: 18,
    gap: 12,
  },
  modalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  modalTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "bold",
    color: "#292929",
  },
  headerCloseIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#FFF4EC",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCloseIconText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#A65A25",
  },
  modalDescription: {
    fontSize: 12,
    color: "#6E655D",
    lineHeight: 17,
  },
  summaryBox: {
    backgroundColor: "#FFF9F2",
    borderWidth: 1,
    borderColor: "#DFD3C5",
    borderRadius: 10,
    padding: 12,
    minHeight: 140,
    fontSize: 12,
    color: "#333333",
    textAlignVertical: "top",
  },
  modalActionColumn: {
    gap: 8,
  },
  whatsappModalButton: {
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: "#F28A24",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  whatsappModalButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  modalScroll: {
    maxHeight: 400,
  },
  modalScrollContent: {
    gap: 12,
  },
  safetyTipBanner: {
    backgroundColor: "#FFF0DD",
    borderWidth: 1,
    borderColor: "#F4C58D",
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  safetyTipTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#A65A25",
  },
  safetyTipText: {
    fontSize: 12,
    color: "#5C4735",
    lineHeight: 17,
  },
  safetyTipBold: {
    fontWeight: "700",
    color: "#333333",
  },
  reportCard: { marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: "#FFF8F0", borderWidth: 1, borderColor: "#F1E2D3", gap: 8 },
  reportInput: { minHeight: 75, padding: 10, borderRadius: 8, borderWidth: 1, borderColor: "#E5D9CC", backgroundColor: "#FFFFFF", color: "#333333", textAlignVertical: "top" },
  reportFeedback: { fontSize: 11, color: "#7A4B1B" },
  reportButton: { minHeight: 40, borderRadius: 8, backgroundColor: "#A8322A", justifyContent: "center", alignItems: "center", paddingHorizontal: 12 },
  reportButtonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  contactCard: {
    backgroundColor: "#FFFBF6",
    borderWidth: 1,
    borderColor: "#EFE4D7",
    borderRadius: 12,
    padding: 13,
    gap: 6,
  },
  contactLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#292929",
  },
  contactSubtitle: {
    fontSize: 12,
    color: "#7B7065",
  },
  contactPhone: {
    fontSize: 16,
    fontWeight: "800",
    color: "#991B1B",
    marginTop: 2,
  },
  contactActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  callButton: {
    flexGrow: 1,
    flexBasis: 100,
    minHeight: 38,
    borderRadius: 8,
    backgroundColor: "#B91C1C",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  callButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  copyNumberButton: {
    flexGrow: 1,
    flexBasis: 110,
    minHeight: 38,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFD3C5",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  copyNumberButtonText: {
    color: "#4B4239",
    fontSize: 12,
    fontWeight: "700",
  },
  contactCopyStatus: {
    fontSize: 11,
    fontWeight: "600",
    color: "#15803D",
  },
  contactCopyStatusError: {
    color: "#991B1B",
  },
  pendingHotlineText: {
    fontSize: 12,
    fontStyle: "italic",
    color: "#8A7F74",
    marginTop: 2,
  },
  emailRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    marginTop: 2,
  },
  emailLabel: {
    fontSize: 12,
    color: "#7B7065",
  },
  emailLink: {
    fontSize: 12,
    fontWeight: "600",
    color: "#A65A25",
    textDecorationLine: "underline",
  },
  contactAddress: {
    fontSize: 11,
    color: "#8A7F74",
    lineHeight: 16,
    marginTop: 2,
  },
  closeModalButton: {
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFD3C5",
    alignItems: "center",
    justifyContent: "center",
  },
  closeModalButtonText: {
    color: "#4B4239",
    fontSize: 13,
    fontWeight: "700",
  },
});
