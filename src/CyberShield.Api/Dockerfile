FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY src/CyberShield.Api/CyberShield.Api.csproj src/CyberShield.Api/
RUN dotnet restore src/CyberShield.Api/CyberShield.Api.csproj

COPY src/CyberShield.Api/ src/CyberShield.Api/
RUN dotnet publish src/CyberShield.Api/CyberShield.Api.csproj \
    --configuration Release --no-restore --output /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
ENTRYPOINT ["dotnet", "CyberShield.Api.dll"]
