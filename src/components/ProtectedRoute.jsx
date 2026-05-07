import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const ProtectedRoute = ({ children, allowedRole }) => {
  const { currentUser, userProfile, loading } = useAuth();

  if (loading) return <div>Loading Auth...</div>;

  if (!currentUser) return <Navigate to="/login" replace />;

  if (allowedRole && userProfile?.role !== allowedRole) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
};

export default ProtectedRoute;
