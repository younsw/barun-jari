/**
 * ADMIN-04 리워드 모니터링: 의심 현장 인증 검토(정상/의심), 회원별 적립, 최근 7일 적립 내역.
 * 만든 날: 2026-11-11
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { listCheckins, listPointActivity, reviewCheckin, type AdminCheckin, type CheckinReview, type PointActivity } from "./adminService";
import { errorText, formatDateTime, pointReasonLabels } from "./adminLabels";
import { getReportPhotoUrl } from "../reports/reportService";
import RefreshButton from "./RefreshButton";

/** 화면 안 보기 전환: 인증 검토·회원별·내역 (만든 날: 2026-11-11) */
type View = "review" | "members" | "history";
/** 인증 검토 상태 한국어 이름 (만든 날: 2026-11-11) */
const reviewLabels: Record<CheckinReview, string> = { none: "검토 전", normal: "정상", suspicious: "의심" };

/** ADMIN-04 리워드 모니터링. 포인트 회수·이용 제한은 추후 협의 — 지금은 확인과 검토 기록만 한다. (만든 날: 2026-11-11) */
export default function AdminRewardsScreen() {
  const [view, setView] = useState<View>("review");
  const [checkins, setCheckins] = useState<AdminCheckin[] | null>(null);
  const [points, setPoints] = useState<PointActivity[] | null>(null);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  // 적립 내역 기간(서버 최대 90일)과 지급 사유 필터
  const [days, setDays] = useState<7 | 30 | 90>(7);
  const [reasonFilter, setReasonFilter] = useState<"all" | "report_accepted" | "onsite_checkin">("all");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [c, p] = await Promise.all([listCheckins(), listPointActivity(days)]);
      setCheckins(c);
      setPoints(p);
    } catch (caught) {
      setError(errorText(caught, "리워드 정보를 불러오지 못했어요."));
      setCheckins([]);
      setPoints([]);
    }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  const perMember = useMemo(() => {
    const map = new Map<string, { nickname: string; total: number; count: number; checkins: number; flagged: number }>();
    points?.forEach((p) => {
      const row = map.get(p.userId) ?? { nickname: p.nickname ?? "탈퇴 회원", total: 0, count: 0, checkins: 0, flagged: 0 };
      row.total += p.amount;
      row.count += 1;
      map.set(p.userId, row);
    });
    checkins?.forEach((c) => {
      const row = map.get(c.userId);
      if (!row) return;
      row.checkins += 1;
      if (c.flagged) row.flagged += 1;
    });
    return [...map.entries()].sort((a, b) => b[1].total - a[1].total);
  }, [points, checkins]);

  const flaggedOpen = (checkins ?? []).filter((c) => c.flagged && c.reviewStatus === "none").length;
  const visibleCheckins = (checkins ?? []).filter((c) => !onlyFlagged || c.flagged);
  const weekTotal = (points ?? []).reduce((sum, p) => sum + p.amount, 0);
  // 지급 사유별 합계: 오류 신고 반영 / 현장 인증
  const byReason = (reason: string) => {
    const rows = (points ?? []).filter((p) => p.reason === reason);
    return { total: rows.reduce((sum, p) => sum + p.amount, 0), count: rows.length };
  };
  const reportPoints = byReason("report_accepted");
  const checkinPoints = byReason("onsite_checkin");
  const visiblePoints = (points ?? []).filter((p) => reasonFilter === "all" || p.reason === reasonFilter);

  return (
    <>
      <div className="admin-summary">
        <div><span>최근 {days}일 지급</span><strong>{points === null ? "-" : `${weekTotal}P`}</strong></div>
        <div><span>검토 필요</span><strong className={flaggedOpen ? "warn" : ""}>{checkins === null ? "-" : `${flaggedOpen}건`}</strong></div>
        <RefreshButton onRefresh={load} />
      </div>
      <div className="admin-point-split">
        <div><span>오류 신고 반영</span><strong>{points === null ? "-" : `${reportPoints.total}P`}</strong><small>{reportPoints.count}건</small></div>
        <div><span>현장 인증</span><strong>{points === null ? "-" : `${checkinPoints.total}P`}</strong><small>{checkinPoints.count}건</small></div>
      </div>
      <div className="admin-chips" role="group" aria-label="기간">
        {([7, 30, 90] as const).map((d) => <button key={d} className={days === d ? "active" : ""} onClick={() => setDays(d)}>최근 {d}일</button>)}
      </div>
      <p className="admin-hint">후원 예산의 &apos;지급&apos;은 기간과 상관없이 지금까지 지급한 전체 포인트예요. 여기 합계는 고른 기간만 보여줘요.</p>
      <p className="admin-hint">의심 기준: 같은 회원이 10분 안에 다시 인증 · 같은 장소를 최근 7일 중 3일 이상 인증. 포인트 회수·이용 제한은 추후 정책을 정한 뒤 붙여요.</p>
      <div className="admin-chips">
        <button className={view === "review" ? "active" : ""} onClick={() => setView("review")}>인증 검토</button>
        <button className={view === "members" ? "active" : ""} onClick={() => setView("members")}>회원별 적립</button>
        <button className={view === "history" ? "active" : ""} onClick={() => setView("history")}>적립 내역</button>
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}

      {view === "review" && (
        <>
          <label className="admin-check">
            <input type="checkbox" checked={onlyFlagged} onChange={(event) => setOnlyFlagged(event.target.checked)} /> 의심 인증만 보기
          </label>
          {checkins !== null && visibleCheckins.length === 0 && <p className="admin-muted">{onlyFlagged ? "의심되는 인증이 없어요." : "인증 기록이 없어요."}</p>}
          <div className="admin-list">
            {visibleCheckins.map((checkin) => <CheckinCard key={checkin.id} checkin={checkin} onSaved={load} />)}
          </div>
        </>
      )}

      {view === "members" && (
        <div className="admin-list">
          {points !== null && perMember.length === 0 && <p className="admin-muted">최근 {days}일 적립이 없어요.</p>}
          {perMember.map(([userId, row]) => (
            <article className="admin-card" key={userId}>
              <div className="admin-card-head">
                <strong>{row.nickname}</strong>
                <span className="role admin">{row.total}P</span>
              </div>
              <small>적립 {row.count}회 · 현장 인증 {row.checkins}회{row.flagged > 0 && ` · 의심 ${row.flagged}건`}</small>
            </article>
          ))}
        </div>
      )}

      {view === "history" && (
        <div className="admin-compact-list">
          <div className="admin-chips" role="group" aria-label="지급 사유">
            <button className={reasonFilter === "all" ? "active" : ""} onClick={() => setReasonFilter("all")}>전체</button>
            <button className={reasonFilter === "report_accepted" ? "active" : ""} onClick={() => setReasonFilter("report_accepted")}>오류 신고</button>
            <button className={reasonFilter === "onsite_checkin" ? "active" : ""} onClick={() => setReasonFilter("onsite_checkin")}>현장 인증</button>
          </div>
          {points !== null && visiblePoints.length === 0 && <p className="admin-muted">최근 {days}일 적립이 없어요.</p>}
          {visiblePoints.map((p) => (
            <div className="row" key={p.id}>
              <div>
                <strong>{p.nickname ?? "탈퇴 회원"} · {pointReasonLabels[p.reason] ?? p.reason}</strong>
                <small>{formatDateTime(p.createdAt)}{p.sponsorName ? ` · ${p.sponsorName} 예산` : " · 후원 대기"}</small>
              </div>
              <b className="plus">+{p.amount}P</b>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** 현장 인증 한 건 카드: 거리·GPS 오차·의심 사유와 검토 버튼 (만든 날: 2026-11-11) */
function CheckinCard({ checkin, onSaved }: { checkin: AdminCheckin; onSaved: () => Promise<void> }) {
  const [note, setNote] = useState(checkin.reviewNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // 인증 사진: 누를 때만 1시간짜리 임시 링크를 받아 보여준다 (비공개 버킷)
  const [photo, setPhoto] = useState<{ state: "hidden" | "loading" | "shown" | "failed"; url?: string }>({ state: "hidden" });

  const togglePhoto = async () => {
    if (photo.state === "shown") return setPhoto({ ...photo, state: "hidden" });
    if (photo.url) return setPhoto({ ...photo, state: "shown" });
    if (!checkin.photoPath) return;
    setPhoto({ state: "loading" });
    const url = await getReportPhotoUrl(checkin.photoPath).catch(() => null);
    setPhoto(url ? { state: "shown", url } : { state: "failed" });
  };

  const save = async (status: CheckinReview) => {
    setBusy(true);
    setError("");
    try {
      await reviewCheckin(checkin.id, status, note);
      await onSaved();
    } catch (caught) {
      setError(errorText(caught, "검토 결과를 저장하지 못했어요."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className={`admin-card ${checkin.flagged && checkin.reviewStatus === "none" ? "flagged" : ""}`}>
      <div className="admin-card-head">
        <strong>{checkin.nickname ?? "탈퇴 회원"}</strong>
        <span className={`review ${checkin.reviewStatus}`}>{reviewLabels[checkin.reviewStatus]}</span>
      </div>
      <small>{checkin.facilityName}</small>
      <small>{formatDateTime(checkin.createdAt)} · 거리 {Math.round(checkin.distanceM ?? 0)}m · GPS 오차 {Math.round(checkin.accuracyM ?? 0)}m · +{checkin.pointsAwarded}P</small>
      {checkin.flagged && (
        <div className="admin-tags">
          {checkin.quickRepeat && <span>10분 안 재인증</span>}
          {checkin.samePlaceDays >= 3 && <span>같은 장소 7일 중 {checkin.samePlaceDays}일</span>}
        </div>
      )}
      {checkin.photoPath
        ? <button className="admin-photo-toggle" onClick={() => void togglePhoto()} disabled={photo.state === "loading"}>
            {photo.state === "loading" ? "사진 불러오는 중…" : photo.state === "shown" ? "사진 접기" : "인증 사진 보기"}
          </button>
        : <small className="admin-muted">첨부 사진 없음</small>}
      {photo.state === "shown" && photo.url && <img className="admin-photo" src={photo.url} alt={`${checkin.facilityName} 현장 인증 사진`} />}
      {photo.state === "failed" && <p className="admin-muted">사진을 불러오지 못했어요.</p>}
      <input className="admin-search compact" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="검토 메모 (선택)" />
      {error && <p className="admin-error" role="alert">{error}</p>}
      <div className="admin-actions three">
        <button className="ghost" onClick={() => void save("normal")} disabled={busy}>정상</button>
        <button className="danger" onClick={() => void save("suspicious")} disabled={busy}>의심</button>
        <button className="ghost" onClick={() => void save("none")} disabled={busy || checkin.reviewStatus === "none"}>검토 취소</button>
      </div>
      {checkin.reviewedAt && <small>검토 {formatDateTime(checkin.reviewedAt)}{checkin.reviewNote && ` · ${checkin.reviewNote}`}</small>}
    </article>
  );
}
