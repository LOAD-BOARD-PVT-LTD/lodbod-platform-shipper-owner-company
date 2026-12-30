import { registerTestMockAdapter } from "@/core/adapters/factory";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";

registerTestMockAdapter(new MockRestAdapter());
