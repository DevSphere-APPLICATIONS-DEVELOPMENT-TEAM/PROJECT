import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from "react-native";
import {
  ALL_SEAT_IDS,
  DEFAULT_SEAT_ORDER,
  SEAT_LABELS,
  clampSeatCount,
  isSeatId,
  type SeatId,
} from "../constants/seats";

export type { SeatId } from "../constants/seats";
export { SEAT_LABELS, DEFAULT_SEAT_ORDER, getSeatLabel } from "../constants/seats";

export type SeatStatus = "available" | "held" | "booked" | "unavailable";

const THIRD_ROW: SeatId[] = ["third_left", "third_middle", "third_right"];
const FOURTH_ROW: SeatId[] = ["fourth_left", "fourth_middle", "fourth_right"];

type VisualSeatPickerProps = {
  maxSeats?: number;
  enabledSeatIds?: SeatId[];
  seatStatuses?: Partial<Record<SeatId, SeatStatus>>;
  seatCaptions?: Partial<Record<SeatId, string>>;
  selectedSeat: SeatId | null;
  onSelectSeat: (seatId: SeatId) => void;
  disabled?: boolean;
  disabledMessage?: string;
};

const LEGEND_ITEMS: { key: string; label: string; swatchStyle: ViewStyle }[] = [
  { key: "available", label: "Available", swatchStyle: { backgroundColor: "#FFFDF9", borderColor: "#DFD3C5" } },
  { key: "selected", label: "Selected", swatchStyle: { backgroundColor: "#F28A24", borderColor: "#D97212" } },
  { key: "held", label: "Held", swatchStyle: { backgroundColor: "#FEF3C7", borderColor: "#F59E0B" } },
  { key: "booked", label: "Booked", swatchStyle: { backgroundColor: "#FEE2E2", borderColor: "#EF4444" } },
  { key: "unavailable", label: "Unavailable", swatchStyle: { backgroundColor: "#F1EFEC", borderColor: "#D7D1C9" } },
];

export default function VisualSeatPicker({
  maxSeats = 4,
  enabledSeatIds,
  seatStatuses,
  seatCaptions,
  selectedSeat,
  onSelectSeat,
  disabled = false,
  disabledMessage,
}: VisualSeatPickerProps) {
  const clampedMaxSeats = useMemo(() => clampSeatCount(maxSeats), [maxSeats]);

  const enabledSet = useMemo(() => {
    if (enabledSeatIds) {
      return new Set<SeatId>(enabledSeatIds.filter(isSeatId));
    }
    return new Set<SeatId>(DEFAULT_SEAT_ORDER.slice(0, clampedMaxSeats));
  }, [enabledSeatIds, clampedMaxSeats]);

  const effectiveStatuses = useMemo(() => {
    const result = {} as Record<SeatId, SeatStatus>;
    for (const seatId of ALL_SEAT_IDS) {
      result[seatId] = enabledSet.has(seatId)
        ? seatStatuses?.[seatId] ?? "available"
        : "unavailable";
    }
    return result;
  }, [enabledSet, seatStatuses]);

  // Rows grow with capacity; any row holding an active lock is always shown.
  const layout = useMemo(() => {
    const visible = new Set<SeatId>(enabledSet);
    for (const seatId of ALL_SEAT_IDS) {
      const status = seatStatuses?.[seatId];
      if (status === "held" || status === "booked") visible.add(seatId);
    }
    const showFourthRow = FOURTH_ROW.some((id) => visible.has(id));
    const showThirdRow = showFourthRow || THIRD_ROW.some((id) => visible.has(id));
    return {
      showFrontMiddle: visible.has("front_middle"),
      showThirdRow,
      showFourthRow,
    };
  }, [enabledSet, seatStatuses]);

  const hasAnyAvailableSeat = useMemo(
    () => ALL_SEAT_IDS.some((seatId) => effectiveStatuses[seatId] === "available"),
    [effectiveStatuses]
  );

  const validSelectedSeat =
    selectedSeat && effectiveStatuses[selectedSeat] === "available"
      ? selectedSeat
      : null;

  const renderPassengerSeat = (seatId: SeatId, compact = false) => {
    const status = effectiveStatuses[seatId];
    const isSelected = validSelectedSeat === seatId;
    const isInteractive = !disabled && status === "available";

    const statusCaption = isSelected
      ? "Selected"
      : seatCaptions?.[seatId]
      ? seatCaptions[seatId]!
      : status === "available"
      ? "Available"
      : status === "held"
      ? "Held"
      : status === "booked"
      ? "Booked"
      : "Unavailable";

    const accessibilityStatus = isSelected
      ? "Selected"
      : status === "held"
      ? "Held — Pending Payment"
      : statusCaption;

    const visualState = isSelected ? "selected" : status;

    return (
      <TouchableOpacity
        key={seatId}
        activeOpacity={0.8}
        disabled={!isInteractive}
        onPress={() => onSelectSeat(seatId)}
        accessibilityRole="button"
        accessibilityLabel={`${SEAT_LABELS[seatId]} seat, ${accessibilityStatus}`}
        accessibilityState={{ disabled: !isInteractive, selected: isSelected }}
        style={[
          styles.seatBase,
          compact && styles.seatCompact,
          visualState === "available" && styles.seatAvailable,
          visualState === "selected" && styles.seatSelected,
          visualState === "held" && styles.seatHeld,
          visualState === "booked" && styles.seatBooked,
          visualState === "unavailable" && styles.seatUnavailable,
          disabled && status === "available" && !isSelected && styles.seatDisabledOverlay,
        ]}
      >
        <View
          style={[
            styles.headrest,
            visualState === "selected" && styles.headrestSelected,
            visualState === "held" && styles.headrestHeld,
            visualState === "booked" && styles.headrestBooked,
            visualState === "unavailable" && styles.headrestUnavailable,
          ]}
        />
        <Text
          numberOfLines={2}
          style={[
            styles.seatLabel,
            compact && styles.seatLabelCompact,
            visualState === "selected" && styles.seatLabelSelected,
            visualState === "held" && styles.seatLabelHeld,
            visualState === "booked" && styles.seatLabelBooked,
            visualState === "unavailable" && styles.seatLabelUnavailable,
          ]}
        >
          {SEAT_LABELS[seatId]}
        </Text>
        <Text
          numberOfLines={1}
          style={[
            styles.seatStatusText,
            visualState === "selected" && styles.seatStatusSelected,
            visualState === "held" && styles.seatStatusHeld,
            visualState === "booked" && styles.seatStatusBooked,
            visualState === "unavailable" && styles.seatStatusUnavailable,
          ]}
        >
          {statusCaption}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderBenchRow = (caption: string, seatIds: SeatId[]) => (
    <React.Fragment key={caption}>
      <View style={styles.cabinDivider} />
      <View style={styles.rowHeader}>
        <Text style={styles.rowCaption}>{caption}</Text>
      </View>
      <View style={styles.rearRow}>
        {seatIds.map((seatId) => (
          <View key={seatId} style={styles.rearSlot}>
            {renderPassengerSeat(seatId, true)}
          </View>
        ))}
      </View>
    </React.Fragment>
  );

  return (
    <View style={styles.wrapper}>
      <Text style={styles.subtitle}>
        Right-hand drive layout · Tap an open seat
      </Text>

      {/* Top-down car outline built with pure RN Views for Web + Native reliability */}
      <View style={styles.carFrame}>
        <View style={styles.hoodIndicator}>
          <View style={styles.hoodLine} />
          <Text style={styles.windshieldText}>FRONT WINDSHIELD</Text>
          <View style={styles.hoodLine} />
        </View>

        <View style={styles.windshield} />

        {/* Front Row: Front Left | (Front Middle on 11-seat rides) | Driver (RHD) */}
        <View style={styles.rowHeader}>
          <Text style={styles.rowCaption}>Front Row</Text>
        </View>
        <View style={[styles.frontRow, layout.showFrontMiddle && styles.frontRowWide]}>
          <View style={styles.frontSlot}>{renderPassengerSeat("front_left", layout.showFrontMiddle)}</View>
          {layout.showFrontMiddle ? (
            <View style={styles.frontSlot}>{renderPassengerSeat("front_middle", true)}</View>
          ) : null}
          <View style={styles.frontSlot}>
            <View
              accessible
              accessibilityLabel="Driver seat, non-selectable"
              style={[styles.seatBase, layout.showFrontMiddle && styles.seatCompact, styles.driverSeat]}
            >
              <View style={[styles.headrest, styles.headrestDriver]} />
              <View style={styles.driverBadge}>
                <Text style={styles.driverBadgeText}>RHD</Text>
              </View>
              <Text style={styles.driverLabel}>Driver</Text>
              <Text style={styles.driverSubLabel}>Steering</Text>
            </View>
          </View>
        </View>

        <View style={styles.cabinDivider} />

        {/* Rear Row: Rear Left | Rear Middle | Rear Right */}
        <View style={styles.rowHeader}>
          <Text style={styles.rowCaption}>Rear Row</Text>
        </View>
        <View style={styles.rearRow}>
          <View style={styles.rearSlot}>{renderPassengerSeat("rear_left", true)}</View>
          <View style={styles.rearSlot}>{renderPassengerSeat("rear_middle", true)}</View>
          <View style={styles.rearSlot}>{renderPassengerSeat("rear_right", true)}</View>
        </View>

        {layout.showThirdRow ? renderBenchRow("Third Row", THIRD_ROW) : null}
        {layout.showFourthRow ? renderBenchRow("Fourth Row", FOURTH_ROW) : null}

        <View style={styles.rearGlass} />
      </View>

      {/* Compact color legend */}
      <View style={styles.legend}>
        {LEGEND_ITEMS.map((item) => (
          <View key={item.key} style={styles.legendItem}>
            <View style={[styles.legendSwatch, item.swatchStyle]} />
            <Text style={styles.legendLabel}>{item.label}</Text>
          </View>
        ))}
      </View>

      {/* Selected seat summary */}
      <View style={styles.summaryBox}>
        {validSelectedSeat ? (
          <Text style={styles.summaryText}>
            Selected seat:{" "}
            <Text style={styles.summaryHighlight}>
              {SEAT_LABELS[validSelectedSeat]}
            </Text>
          </Text>
        ) : (
          <Text style={styles.summaryMuted}>
            {disabled && disabledMessage
              ? disabledMessage
              : hasAnyAvailableSeat
              ? "Tap an available seat above"
              : "No passenger seats available on this ride"}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
    alignItems: "center",
  },
  subtitle: {
    fontSize: 12,
    color: "#8A7F74",
    marginBottom: 14,
    textAlign: "center",
  },
  carFrame: {
    width: "100%",
    maxWidth: 340,
    alignSelf: "center",
    backgroundColor: "#FFFBF6",
    borderWidth: 1.5,
    borderColor: "#E5D6C5",
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  hoodIndicator: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 6,
  },
  hoodLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#E8DDD0",
  },
  windshieldText: {
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1,
    color: "#9C8F82",
  },
  windshield: {
    height: 14,
    borderRadius: 10,
    backgroundColor: "#EFE6DC",
    borderWidth: 1,
    borderColor: "#E2D5C6",
    marginBottom: 12,
  },
  rowHeader: {
    marginBottom: 6,
  },
  rowCaption: {
    fontSize: 11,
    fontWeight: "700",
    color: "#8D8074",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  frontRow: {
    flexDirection: "row",
    gap: 12,
  },
  frontRowWide: {
    gap: 8,
  },
  frontSlot: {
    flex: 1,
    minWidth: 0,
  },
  cabinDivider: {
    height: 1,
    backgroundColor: "#EFE4D7",
    marginVertical: 14,
  },
  rearRow: {
    flexDirection: "row",
    gap: 8,
  },
  rearSlot: {
    flex: 1,
    minWidth: 0,
  },
  rearGlass: {
    height: 8,
    width: "72%",
    alignSelf: "center",
    borderRadius: 6,
    backgroundColor: "#EFE6DC",
    marginTop: 14,
  },
  seatBase: {
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  seatCompact: {
    minHeight: 76,
    paddingHorizontal: 4,
  },
  seatAvailable: {
    backgroundColor: "#FFFFFF",
    borderColor: "#DFD3C5",
  },
  seatSelected: {
    backgroundColor: "#F28A24",
    borderColor: "#D97212",
  },
  seatHeld: {
    backgroundColor: "#FEF3C7",
    borderColor: "#F59E0B",
  },
  seatBooked: {
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
  },
  seatUnavailable: {
    backgroundColor: "#F1EFEC",
    borderColor: "#D7D1C9",
  },
  seatDisabledOverlay: {
    opacity: 0.65,
  },
  headrest: {
    width: 26,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E5DACD",
    marginBottom: 2,
  },
  headrestSelected: {
    backgroundColor: "#FFD7AE",
  },
  headrestHeld: {
    backgroundColor: "#FCD34D",
  },
  headrestBooked: {
    backgroundColor: "#FCA5A5",
  },
  headrestUnavailable: {
    backgroundColor: "#DAD4CC",
  },
  headrestDriver: {
    backgroundColor: "#CFC9C0",
  },
  seatLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#333333",
    textAlign: "center",
  },
  seatLabelCompact: {
    fontSize: 11,
  },
  seatLabelSelected: {
    color: "#FFFFFF",
  },
  seatLabelHeld: {
    color: "#92400E",
  },
  seatLabelBooked: {
    color: "#991B1B",
  },
  seatLabelUnavailable: {
    color: "#8E877F",
  },
  seatStatusText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#8B7E72",
    textAlign: "center",
  },
  seatStatusSelected: {
    color: "#FFF4E8",
  },
  seatStatusHeld: {
    color: "#B45309",
  },
  seatStatusBooked: {
    color: "#B91C1C",
  },
  seatStatusUnavailable: {
    color: "#9A938B",
  },
  driverSeat: {
    backgroundColor: "#EFECE8",
    borderColor: "#D5CFC7",
  },
  driverBadge: {
    backgroundColor: "#DED8D0",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  driverBadgeText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#6B645C",
    letterSpacing: 0.4,
  },
  driverLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#6B645C",
    textAlign: "center",
  },
  driverSubLabel: {
    fontSize: 10,
    fontWeight: "600",
    color: "#8C847B",
    textAlign: "center",
  },
  legend: {
    width: "100%",
    maxWidth: 340,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    marginTop: 14,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendSwatch: {
    width: 12,
    height: 12,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  legendLabel: {
    fontSize: 11,
    color: "#6E655D",
    fontWeight: "600",
  },
  summaryBox: {
    width: "100%",
    maxWidth: 340,
    marginTop: 14,
    backgroundColor: "#FFF6EB",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#F2DFC8",
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: "center",
  },
  summaryText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#4B4239",
    textAlign: "center",
  },
  summaryHighlight: {
    color: "#D97212",
    fontWeight: "700",
  },
  summaryMuted: {
    fontSize: 12,
    fontWeight: "600",
    color: "#8A7F74",
    textAlign: "center",
  },
});
