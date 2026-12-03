// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext } from "../context/AuthContext";
import ProducerOnboardingModal from "./ProducerOnboardingModal";

/*
 * The producer sign-up must open at all. In August the `motion` import was dropped while the modal
 * still rendered <motion.div>; the build passed (an undefined JSX name is not a build error) and
 * every "Join as Producer" crashed the whole site in production. Rendering it here is the check the
 * build does not do.
 */
vi.mock("../services/api", () => ({
  default: { get: vi.fn().mockResolvedValue({ data: {} }), post: vi.fn(), put: vi.fn() },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let join;

const field = (placeholder) => document.body.querySelector(`input[placeholder="${placeholder}"]`);
const button = (text) => [...document.body.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
const typeInto = (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

const render = async () => {
  await act(async () => root.render(
    <AuthContext.Provider value={{ user: null, join, setUser: vi.fn(), updateSessionUser: vi.fn() }}>
      <MemoryRouter>
        <ProducerOnboardingModal open onClose={vi.fn()} onComplete={vi.fn()} />
      </MemoryRouter>
    </AuthContext.Provider>,
  ));
};

beforeEach(() => {
  localStorage.clear();
  join = vi.fn();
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

describe("ProducerOnboardingModal", () => {
  it("opens on the first step instead of crashing", async () => {
    await render();
    expect(document.body.textContent).toContain("Full Name");
    expect(field("e.g. Rajesh Kumar")).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/crashed|is not defined/i);
  });

  it("returns to the contact step with the message under the email when the email is taken", async () => {
    const message = "An account with this email already exists. Please log in instead.";
    join.mockRejectedValueOnce({ response: { status: 400, data: { message, field: "email", emailInUse: true } } });
    await render();

    await act(async () => typeInto(field("e.g. Rajesh Kumar"), "Test Producer"));
    await act(async () => button("Continue").click());
    await act(async () => typeInto(field("producer@example.com"), "taken@ckript.test"));
    await act(async () => typeInto(field("+91 00000 00000"), "+91 91234 56789"));
    await act(async () => button("Continue").click());
    await act(async () => typeInto(field("Min. 8 characters"), "Str0ng!Passw0rd"));
    await act(async () => button("Create Account").click());

    expect(join).toHaveBeenCalledWith(expect.objectContaining({ email: "taken@ckript.test", phone: "+91 91234 56789" }));
    const email = field("producer@example.com");
    expect(email).not.toBeNull(); // back on the contact step
    expect(email.closest(".pom-field, div").parentElement.textContent).toContain(message);
  });
});
