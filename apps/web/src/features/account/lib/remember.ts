import { defaultStore, type MemberInfo } from '@/shared/lib/slots'

/** Move the slot store to the member the code just signed in (carries guest progress over). */
export function rememberSignedInMember(member: MemberInfo): void {
  defaultStore().adoptMember(member)
}
