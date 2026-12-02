// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import EditProfileModal from "./EditProfileModal";

/*
 * Changing the phone number to one another account holds: the server refuses with 409 and names the
 * field. The modal must say so where the person can see it — the phone field lives on the Basic tab,
 * which may not be the tab they saved from.
 */
vi.mock("../services/api", () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MESSAGE = "This phone number is already linked to another Ckript account. Please use a different number.";

const profile = {
  _id: "u-me",
  role: "creator",
  name: "Mira Sen",
  email: "mira@example.com",
  phone: "+91 90000 22222",
  bio: "Writes stories about memory and place.",
  writerProfile: { username: "mira", genres: [], specializedTags: [] },
};

let container;
let root;

const textOf = () => document.body.textContent;
const buttonWith = (text) => [...document.body.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const phoneInput = () => document.body.querySelector('input[placeholder="+91 00000 00000"]');

const typeInto = (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

beforeEach(() => {
  api.get.mockResolvedValue({ data: {} });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("EditProfileModal — a phone number another account holds", () => {
  it("says so in the banner and beside the phone field, back on the Basic tab", async () => {
    api.put.mockRejectedValueOnce({ response: { status: 409, data: { message: MESSAGE, field: "phone", phoneInUse: true } } });
    const onUpdate = vi.fn();
    await act(async () => root.render(<EditProfileModal profile={profile} onClose={vi.fn()} onUpdate={onUpdate} />));

    await act(async () => typeInto(phoneInput(), "+91 98765 43210"));
    await act(async () => buttonWith("Genres").click()); // save from a tab that does not show the phone field
    expect(phoneInput()).toBeNull();

    await act(async () => buttonWith("Save Changes").click());

    expect(api.put).toHaveBeenCalledWith("/users/update", expect.objectContaining({ phone: "+91 98765 43210" }));
    expect(onUpdate).not.toHaveBeenCalled();
    const phone = phoneInput();
    expect(phone).not.toBeNull(); // back on Basic
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(phone.parentElement.textContent).toContain(MESSAGE);
    expect(textOf().split(MESSAGE).length - 1).toBe(2); // banner + field
  });

  it("clears the field message once the number is edited", async () => {
    api.put.mockRejectedValueOnce({ response: { status: 409, data: { message: MESSAGE, field: "phone", phoneInUse: true } } });
    await act(async () => root.render(<EditProfileModal profile={profile} onClose={vi.fn()} onUpdate={vi.fn()} />));
    await act(async () => typeInto(phoneInput(), "+91 98765 43210"));
    await act(async () => buttonWith("Save Changes").click());
    expect(phoneInput().getAttribute("aria-invalid")).toBe("true");

    await act(async () => typeInto(phoneInput(), "+91 91234 56789"));
    expect(phoneInput().getAttribute("aria-invalid")).toBe("false");
    expect(phoneInput().parentElement.textContent).not.toContain(MESSAGE);
  });

  it("leaves other refusals in the banner only", async () => {
    api.put.mockRejectedValueOnce({ response: { status: 500, data: { message: "Failed to update profile" } } });
    await act(async () => root.render(<EditProfileModal profile={profile} onClose={vi.fn()} onUpdate={vi.fn()} />));
    await act(async () => buttonWith("Save Changes").click());
    expect(textOf()).toContain("Failed to update profile");
    expect(phoneInput().getAttribute("aria-invalid")).toBe("false");
  });
});
