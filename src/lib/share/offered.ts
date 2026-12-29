import { useSyncExternalStore } from "react";
import { getToday, watchClock } from "../device/today";

/**
 * The day the privacy policy that covers the recovery link and the mail for a
 * new password takes effect. The app offers neither before. Once that day has
 * passed, this file can go.
 */
const FROM = "2026-12-30";

const getBuildDay = () => process.env.BUILT_AT?.slice(0, 10) ?? "";

export const useCanRecover = () => useSyncExternalStore(watchClock, getToday, getBuildDay) >= FROM;
