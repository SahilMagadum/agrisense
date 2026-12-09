import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { LoadingState } from "./components/LoadingState";
import { TechnicalViewProvider } from "./components/TechnicalViewContext";

const Home = lazy(() => import("./pages/Home"));
const Prediction = lazy(() => import("./pages/Prediction"));
const Experiments = lazy(() => import("./pages/Experiments"));
const Analytics = lazy(() => import("./pages/Analytics"));
const About = lazy(() => import("./pages/About"));

export default function App() {
  return (
    <TechnicalViewProvider>
      <Layout>
        <Suspense fallback={<LoadingState label="Loading page…" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/prediction" element={<Prediction />} />
            <Route path="/experiments" element={<Experiments />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </TechnicalViewProvider>
  );
}
