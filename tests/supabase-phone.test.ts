import { describe, expect, it } from "vitest"
import { isValidPhone, normalizePhone, phoneDigits, phoneToEmail } from "@/lib/supabase/phone"

describe("supabase phone helpers", () => {
  it("normalizes phone numbers to a single canonical form", () => {
    expect(normalizePhone("+251 911 000 001")).toBe("+251911000001")
    expect(normalizePhone("0911-000-001")).toBe("+251911000001")
    expect(phoneDigits("+251 (911) 000-001")).toBe("251911000001")
  })

  it("derives a deterministic internal email from the phone", () => {
    expect(phoneToEmail("+251911000001")).toBe("p251911000001@example.com")
    expect(phoneToEmail("+251 911 000 001")).toBe(phoneToEmail("+251911000001"))
    expect(phoneToEmail("0911000001")).toBe(phoneToEmail("+251911000001"))
  })

  it("accepts 9 to 15 digits only", () => {
    expect(isValidPhone("+251911000001")).toBe(true)
    expect(isValidPhone("123456789")).toBe(true)
    expect(isValidPhone("12345678")).toBe(false)
    expect(isValidPhone("1234567890123456")).toBe(false)
    expect(isValidPhone("not a phone")).toBe(false)
  })
})
