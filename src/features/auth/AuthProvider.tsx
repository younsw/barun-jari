/**
 * 로그인 상태 관리. 가입·로그인·로그아웃·비밀번호 찾기/변경·닉네임 변경·탈퇴, 관리자의 '사용자 화면으로 보기'.
 * 만든 날: 2026-10-28
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AuthContext, type AuthContextValue } from "./AuthContext";
import { authService } from "./authService";
import type { AppUser, SignUpInput } from "./types";

// 메일 링크로 들어온 주소(#type=recovery, #error_code=...)는 Supabase가 곧 지우므로 처음에 읽어 둔다
// 만든 날: 2026-11-04
const initialHash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
/** 비밀번호 재설정 메일 링크로 들어왔는지 (만든 날: 2026-11-04) */
const openedFromRecoveryLink = initialHash.get("type") === "recovery";
/** 메일 링크가 만료됐을 때 보여줄 안내 (만든 날: 2026-11-04) */
const initialLinkError = initialHash.get("error_code") === "otp_expired"
  ? "메일 링크가 만료됐거나 이미 사용됐어요. 다시 요청해 주세요."
  : initialHash.get("error") ? "메일 링크를 확인하지 못했어요. 다시 요청해 주세요." : "";

/** 닉네임 규칙: 한글·영문·숫자·_ 2~12자 (만든 날: 2026-10-28) */
const NICKNAME_PATTERN = /^[가-힣a-zA-Z0-9_]{2,12}$/;
/** 이메일 형식 검사 (만든 날: 2026-10-28) */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 가입 입력값 검사 (이메일·비밀번호 8자·닉네임·필수 동의) (만든 날: 2026-10-28) */
function validateSignUp(input: SignUpInput) {
  if (!EMAIL_PATTERN.test(input.email.trim())) throw new Error("이메일 형식을 확인해 주세요.");
  if (input.password.length < 8) throw new Error("비밀번호는 8자 이상이어야 해요.");
  if (!NICKNAME_PATTERN.test(input.nickname.trim())) throw new Error("닉네임은 한글·영문·숫자 2~12자로 입력해 주세요.");
  if (!input.agreedTerms || !input.agreedPrivacy) throw new Error("필수 약관에 동의해 주세요.");
}

// "사용자 화면으로 보기"는 이 브라우저에만 기억한다 (권한은 바뀌지 않고 화면만 숨김)
// 만든 날: 2026-11-11
const viewAsUserKey = (userId: string) => `barunjari.viewAsUser.${userId}`;
/** 관리자가 '사용자 화면으로 보기'를 켜 두었는지 브라우저에서 읽는다 (만든 날: 2026-11-11) */
function readViewAsUser(userId: string | undefined) {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(viewAsUserKey(userId)) === "1";
  } catch {
    return false;
  }
}

/** 로그인 상태를 만들어 앱 전체에 제공하는 컴포넌트 (만든 날: 2026-10-28) */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(openedFromRecoveryLink);
  const [linkError, setLinkError] = useState(initialLinkError);
  const [viewAsUser, setViewAsUserState] = useState(false);
  useEffect(() => setViewAsUserState(readViewAsUser(user?.id)), [user?.id]);

  const refresh = useCallback(async () => {
    try {
      setUser(await authService.getCurrentUser());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return authService.onAuthChange((event) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      void refresh();
    });
  }, [refresh]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    isLoggedIn: user !== null,
    isAdmin: user?.isAdmin === true,
    viewAsUser,
    setViewAsUser(on) {
      setViewAsUserState(on);
      if (!user) return;
      try {
        if (on) window.localStorage.setItem(viewAsUserKey(user.id), "1");
        else window.localStorage.removeItem(viewAsUserKey(user.id));
      } catch {
        // 저장소를 못 쓰면 새로고침 시 관리자 화면으로 돌아온다
      }
    },
    showAdminTools: user?.isAdmin === true && !viewAsUser,
    async signUp(input) {
      validateSignUp(input);
      if (!(await authService.isNicknameAvailable(input.nickname.trim()))) throw new Error("이미 쓰는 닉네임이에요. 다른 닉네임을 입력해 주세요.");
      const created = await authService.signUp({ ...input, email: input.email.trim(), nickname: input.nickname.trim() });
      setUser(created);
      return created;
    },
    async signIn(input) {
      const signedIn = await authService.signIn(input);
      setUser(signedIn);
      return signedIn;
    },
    async signOut() {
      await authService.signOut();
      setUser(null);
    },
    passwordRecovery,
    linkError,
    async requestPasswordReset(email) {
      if (!EMAIL_PATTERN.test(email.trim())) throw new Error("이메일 형식을 확인해 주세요.");
      setLinkError("");
      await authService.requestPasswordReset(email.trim());
    },
    async updatePassword(password) {
      if (password.length < 8) throw new Error("비밀번호는 8자 이상이어야 해요.");
      await authService.updatePassword(password);
      setPasswordRecovery(false);
    },
    async changePassword(currentPassword, newPassword) {
      if (!currentPassword) throw new Error("현재 비밀번호를 입력해 주세요.");
      if (newPassword.length < 8) throw new Error("새 비밀번호는 8자 이상이어야 해요.");
      if (newPassword === currentPassword) throw new Error("현재와 다른 비밀번호를 입력해 주세요.");
      await authService.changePassword(currentPassword, newPassword);
    },
    async deleteAccount() {
      await authService.deleteAccount();
      setPasswordRecovery(false);
      setUser(null);
    },
    async updateNickname(nickname) {
      const trimmed = nickname.trim();
      if (!NICKNAME_PATTERN.test(trimmed)) throw new Error("닉네임은 한글·영문·숫자 2~12자로 입력해 주세요.");
      if (!(await authService.isNicknameAvailable(trimmed))) throw new Error("이미 쓰는 닉네임이에요. 다른 닉네임을 입력해 주세요.");
      await authService.updateNickname(trimmed);
      await refresh();
    },
    listMembers: () => authService.listMembers(),
    async setMemberAdmin(userId, isAdmin) {
      await authService.setMemberAdmin(userId, isAdmin);
      if (userId === user?.id) await refresh();
    },
    deleteMember: (userId) => authService.deleteMember(userId),
  }), [user, loading, passwordRecovery, linkError, viewAsUser, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
