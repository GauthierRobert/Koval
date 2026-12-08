FROM ghcr.io/graalvm/native-image-community:25i6-25.0.5.1-ol10 AS builder
RUN microdnf install -y maven findutils
WORKDIR /build/backend
COPY backend/pom.xml .
RUN mvn dependency:go-offline -q
COPY backend/src ./src
COPY skills /build/skills
ENV SPRING_PROFILES_ACTIVE=prod
RUN mvn -Pnative native:compile -DskipTests -q

FROM debian:12-slim
WORKDIR /app
COPY --from=builder /build/backend/target/training-planner-backend ./app
EXPOSE 8080
ENV SPRING_PROFILES_ACTIVE=prod
# Heap capped well under the Cloud Run limit (512Mi): the mapped executable already accounts for
# ~200 MB of resident memory, so the native-image default (80% of the limit, ~410 MB) could let
# the container be killed under load. Live data after a GC is ~60 MB. A 128 MB young generation
# keeps startup GCs short; startup is as fast as with a larger heap. Resident memory peaks at
# ~370 MB (vs ~460 MB with -Xms300m -Xmn200m). Lower -Xmx with the limit if it goes down.
ENTRYPOINT ["./app", "-Xmx256m", "-Xmn128m"]
