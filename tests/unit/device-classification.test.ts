import { classifyDevice } from "@/src/modules/identity/domain/device-classification";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPAD =
  "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 12; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const SMART_TV =
  "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/4.0 TV Safari/537.36";

describe("device classification", () => {
  it("classifies the common client matrix", () => {
    expect(classifyDevice(IPHONE)).toEqual({ deviceType: "phone", suggestedName: "iPhone" });
    expect(classifyDevice(IPAD)).toEqual({ deviceType: "tablet", suggestedName: "iPad" });
    expect(classifyDevice(ANDROID_PHONE)).toEqual({ deviceType: "phone", suggestedName: "Android phone" });
    expect(classifyDevice(ANDROID_TABLET)).toEqual({ deviceType: "tablet", suggestedName: "Android tablet" });
    expect(classifyDevice(WINDOWS)).toEqual({ deviceType: "computer", suggestedName: "Windows PC" });
    expect(classifyDevice(MAC)).toEqual({ deviceType: "computer", suggestedName: "Mac" });
    expect(classifyDevice(SMART_TV)).toEqual({ deviceType: "tv", suggestedName: "Smart TV" });
  });

  it("fails open to `other` for an empty or unrecognised User-Agent", () => {
    expect(classifyDevice("")).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice(null)).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice(undefined)).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
    expect(classifyDevice("curl/8.4.0")).toEqual({ deviceType: "other", suggestedName: "Unknown device" });
  });

  it("treats an Android UA without `Mobile` as a tablet", () => {
    expect(classifyDevice(ANDROID_TABLET).deviceType).toBe("tablet");
    expect(classifyDevice(ANDROID_PHONE).deviceType).toBe("phone");
  });
});
